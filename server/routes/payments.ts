import crypto from 'node:crypto';
import { Router } from 'express';
import { getAppBaseUrl, getPayPalConfig } from '../config/env.ts';
import { repository } from '../db/repository.ts';
import { incrementCouponUse, validateCoupon } from '../services/coupons.ts';
import { logger } from '../services/logger.ts';
import {
  capturePayPalCheckoutOrder,
  createPayPalCheckoutOrder,
  generatePayPalQrDataUrl,
  verifyPayPalWebhookSignature,
} from '../services/paypal.ts';
import { createRateLimiter } from '../services/rateLimit.ts';
import { requireAuth } from '../services/session.ts';

export const paymentsRouter = Router();

const paymentRateLimit = createRateLimiter({
  keyPrefix: 'payments',
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyByUser: true,
  message: 'Too many checkout requests. Please wait a minute and try again.',
});

// Tracks discounted order totals & applied coupons between create-order and capture-order.
const pendingOrderMeta = new Map<
  string,
  { expectedAmount: number; couponCode?: string; postId: string; userId: string }
>();

paymentsRouter.post('/coupon/validate', requireAuth, paymentRateLimit, async (req, res) => {
  try {
    const postId = String(req.body?.postId || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!postId) {
      res.status(400).json({ error: 'postId is required.' });
      return;
    }

    const post = await repository.getPostById(postId, req.authUser!.id, req.authUser!.role);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (post.price <= 0) {
      res.status(400).json({ error: 'This product is already free.' });
      return;
    }

    const result = await validateCoupon(code, post.price);
    res.json(result);
  } catch (err) {
    console.error('POST /api/payments/coupon/validate error:', err);
    res.status(500).json({ error: 'Unable to validate promo code right now.' });
  }
});

paymentsRouter.post('/paypal/create-order', requireAuth, paymentRateLimit, async (req, res) => {
  try {
    const postId = String(req.body?.postId || '').trim();
    const payerEmail = req.body?.payerEmail ? String(req.body.payerEmail).trim() : null;
    const payerName = req.body?.payerName ? String(req.body.payerName).trim() : null;
    const note = req.body?.note ? String(req.body.note).trim() : null;
    const couponCodeRaw = req.body?.couponCode ? String(req.body.couponCode).trim() : '';
    const userId = req.authUser!.id;

    if (!postId) {
      res.status(400).json({ error: 'postId is required.' });
      return;
    }

    const post = await repository.getPostById(postId, userId);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    if (post.price <= 0) {
      res.status(400).json({ error: 'This post is free and does not require payment.' });
      return;
    }

    // Server-side promo code validation (never trust client price)
    let finalAmount = post.price;
    let appliedCoupon: string | undefined;
    let discountPercent = 0;

    if (couponCodeRaw) {
      const check = await validateCoupon(couponCodeRaw, post.price);
      if (!check.valid) {
        res.status(400).json({ error: check.reason || 'Invalid promo code.' });
        return;
      }
      finalAmount = check.finalPrice;
      appliedCoupon = check.code;
      discountPercent = check.discountPercent;
    }

    // 100%-off promo code unlocks immediately without PayPal
    if (finalAmount <= 0 && appliedCoupon) {
      const freeOrderId = `PP-COUPON-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      await repository.upsertPurchaseAndTransaction({
        userId,
        postId,
        amount: 0,
        currency: 'USD',
        status: 'completed',
        paypalOrderId: freeOrderId,
        paypalCaptureId: `COUPON-${appliedCoupon}`,
        payerEmail,
        payerName,
        note: note || `Unlocked with 100% promo code ${appliedCoupon}`,
        rawPayload: { couponCode: appliedCoupon, discountPercent },
      });
      await incrementCouponUse(appliedCoupon);

      res.json({
        success: true,
        unlockedFree: true,
        orderId: freeOrderId,
        approvalUrl: null,
        qrCodeDataUrl: null,
        qrTargetUrl: null,
        mode: getPayPalConfig().configured ? getPayPalConfig().mode : 'preview',
        amount: 0,
        originalAmount: post.price,
        discountPercent,
        couponCode: appliedCoupon,
        currency: 'USD',
      });
      return;
    }

    const baseUrl = getAppBaseUrl(req.get('host'), req.protocol);
    const returnUrl = `${baseUrl}/payment/success?postId=${encodeURIComponent(postId)}`;
    const cancelUrl = `${baseUrl}/payment/cancel?postId=${encodeURIComponent(postId)}`;

    const order = await createPayPalCheckoutOrder({
      amount: finalAmount,
      currency: 'USD',
      description: `Companion Post: ${post.title}`,
      referenceId: `${postId}:${userId}`,
      postId,
      userId,
      returnUrl,
      cancelUrl,
    });

    pendingOrderMeta.set(order.orderId, {
      expectedAmount: finalAmount,
      couponCode: appliedCoupon,
      postId,
      userId,
    });

    await repository.upsertPurchaseAndTransaction({
      userId,
      postId,
      amount: finalAmount,
      currency: 'USD',
      status: 'pending',
      paypalOrderId: order.orderId,
      payerEmail,
      payerName,
      note: appliedCoupon ? `${note ? `${note} · ` : ''}Coupon ${appliedCoupon}` : note,
      rawPayload: order.raw,
    });

    // Generate scannable PayPal QR code (uses live/sandbox approvalUrl, or paypal.me in preview mode)
    const ppCfg = getPayPalConfig();
    const qrTargetUrl =
      order.approvalUrl ||
      `https://www.paypal.com/paypalme/${encodeURIComponent(ppCfg.meHandle)}/${finalAmount.toFixed(2)}USD`;
    const qrCodeDataUrl = await generatePayPalQrDataUrl(qrTargetUrl);

    res.json({
      success: true,
      unlockedFree: false,
      orderId: order.orderId,
      approvalUrl: order.approvalUrl,
      qrCodeDataUrl,
      qrTargetUrl,
      mode: order.mode,
      amount: finalAmount,
      originalAmount: post.price,
      discountPercent,
      couponCode: appliedCoupon,
      currency: 'USD',
    });
  } catch (err) {
    console.error('POST /api/payments/paypal/create-order error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to create PayPal order.',
    });
  }
});

paymentsRouter.post('/paypal/capture-order', requireAuth, paymentRateLimit, async (req, res) => {
  try {
    const orderId = String(req.body?.orderId || '').trim();
    const postId = String(req.body?.postId || '').trim();
    const payerEmail = req.body?.payerEmail ? String(req.body.payerEmail).trim() : undefined;
    const payerName = req.body?.payerName ? String(req.body.payerName).trim() : undefined;
    const note = req.body?.note ? String(req.body.note).trim() : null;
    const userId = req.authUser!.id;

    if (!orderId || !postId) {
      res.status(400).json({ error: 'orderId and postId are required.' });
      return;
    }

    const post = await repository.getPostById(postId, userId);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    // Already unlocked via webhook? Return immediately.
    if (post.hasPurchased) {
      res.json({
        success: true,
        verified: true,
        orderId,
        captureId: 'ALREADY-UNLOCKED',
        status: 'completed',
      });
      return;
    }

    // Prefer in-memory fast path; fall back to DB purchase row if the server
    // restarted or another instance created the order.
    let orderMeta = pendingOrderMeta.get(orderId);
    if (!orderMeta || orderMeta.postId !== postId || orderMeta.userId !== userId) {
      const dbPending = await repository.findPendingPurchaseByOrderId(orderId, userId, postId);
      if (dbPending) {
        orderMeta = {
          expectedAmount: dbPending.expectedAmount,
          couponCode: dbPending.couponCode,
          postId,
          userId,
        };
      }
    }
    const expectedAmount =
      orderMeta && orderMeta.postId === postId && orderMeta.userId === userId
        ? orderMeta.expectedAmount
        : post.price;

    const capture = await capturePayPalCheckoutOrder({
      orderId,
      expectedAmount,
      postId,
      userId,
      payerEmail,
      payerName,
    });

    if (!capture.verified) {
      res.status(200).json({
        success: false,
        verified: false,
        pendingApproval: Boolean(capture.pendingApproval),
        orderId,
        status: capture.status || 'PENDING_APPROVAL',
        error: capture.message || 'Complete approval in PayPal first, then tap Verify & Unlock.',
      });
      return;
    }

    await repository.upsertPurchaseAndTransaction({
      userId,
      postId,
      amount: expectedAmount,
      currency: capture.currency,
      status: 'completed',
      paypalOrderId: orderId,
      paypalCaptureId: capture.captureId,
      payerEmail: capture.payerEmail || null,
      payerName: capture.payerName || null,
      note,
      rawPayload: capture.raw,
    });

    if (orderMeta?.couponCode) {
      await incrementCouponUse(orderMeta.couponCode);
    }
    pendingOrderMeta.delete(orderId);

    res.json({
      success: true,
      verified: true,
      orderId,
      captureId: capture.captureId,
      status: 'completed',
    });
  } catch (err) {
    logger.error('paypal.capture_order.failed', { err });
    res.status(400).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to verify PayPal payment.',
    });
  }
});

/** Allows the QR checkout modal to poll whether a phone/webhook payment unlocked the post. */
paymentsRouter.get('/paypal/order-status/:postId', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const post = await repository.getPostById(req.params.postId, req.authUser!.id, req.authUser!.role);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    res.json({ unlocked: Boolean(post.hasPurchased || !post.isPreview) });
  } catch {
    res.status(500).json({ error: 'Unable to check payment status.' });
  }
});

/**
 * PayPal Webhook receiver (`PAYMENT.CAPTURE.COMPLETED` / `CHECKOUT.ORDER.APPROVED`).
 * Verifies the cryptographic signature with PayPal before unlocking the purchase,
 * so buyers still receive instant access even if they close their browser after paying.
 */
paymentsRouter.post('/paypal/webhook', async (req, res) => {
  try {
    const event = req.body as {
      event_type?: string;
      resource?: {
        id?: string;
        custom_id?: string;
        amount?: { value?: string; currency_code?: string };
        supplementary_data?: { related_ids?: { order_id?: string } };
        purchase_units?: Array<{ reference_id?: string; amount?: { value?: string; currency_code?: string } }>;
      };
    };

    const verified = await verifyPayPalWebhookSignature(req.headers, event);
    if (!verified) {
      res.status(400).json({ error: 'Invalid PayPal webhook signature.' });
      return;
    }

    const eventType = String(event?.event_type || '');
    if (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.APPROVED') {
      const resource = event.resource;
      const orderId =
        resource?.supplementary_data?.related_ids?.order_id || resource?.id || '';
      const refFromUnit = resource?.purchase_units?.[0]?.reference_id || resource?.custom_id || '';
      const meta = orderId ? pendingOrderMeta.get(orderId) : undefined;

      let postId = meta?.postId || '';
      let userId = meta?.userId || '';
      if ((!postId || !userId) && refFromUnit.includes(':')) {
        const [p, u] = refFromUnit.split(':');
        postId = postId || p;
        userId = userId || u;
      }

      if (postId && userId) {
        const amount =
          Number(resource?.amount?.value) ||
          Number(resource?.purchase_units?.[0]?.amount?.value) ||
          meta?.expectedAmount ||
          0;
        const currency =
          resource?.amount?.currency_code ||
          resource?.purchase_units?.[0]?.amount?.currency_code ||
          'USD';

        await repository.upsertPurchaseAndTransaction({
          userId,
          postId,
          amount,
          currency,
          status: 'completed',
          paypalOrderId: orderId || null,
          paypalCaptureId: resource?.id || null,
          note: `Unlocked via PayPal webhook (${eventType})`,
          rawPayload: event,
        });

        if (meta?.couponCode) {
          await incrementCouponUse(meta.couponCode);
        }
        if (orderId) pendingOrderMeta.delete(orderId);
      }
    } else if (
      eventType === 'PAYMENT.CAPTURE.REFUNDED' ||
      eventType === 'PAYMENT.CAPTURE.REVERSED'
    ) {
      const resource = event.resource as {
        id?: string;
        supplementary_data?: { related_ids?: { order_id?: string; capture_id?: string } };
        links?: Array<{ rel?: string; href?: string }>;
      } | undefined;
      const orderId = resource?.supplementary_data?.related_ids?.order_id || null;
      // PayPal refund payloads include the original capture ID in supplementary_data or links[rel=up]
      const upLink = resource?.links?.find((l) => l.rel === 'up')?.href || '';
      const captureFromLink = upLink.match(/\/captures\/([^/?#]+)/i)?.[1] || null;
      const captureId =
        resource?.supplementary_data?.related_ids?.capture_id ||
        captureFromLink ||
        resource?.id ||
        null;

      const revoked = await repository.revokePurchaseByPayPalIds({
        orderId,
        captureId,
        reason: `Revoked via PayPal webhook (${eventType})`,
        rawPayload: event,
      });
      logger.warn('paypal.webhook.refund_revoked', {
        eventType,
        orderId,
        captureId,
        revoked: revoked.revoked,
      });
    }

    res.status(200).json({ received: true });
  } catch (err) {
    logger.error('paypal.webhook.failed', { err });
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

function renderPaymentReturnHtml(opts: {
  ok: boolean;
  title: string;
  body: string;
}): string {
  const accent = opts.ok ? '#16a34a' : '#d97706';
  const icon = opts.ok
    ? '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
    : '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${opts.title} — Companion</title><style>*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#0b0d12;color:#f3f4f6}body{display:flex;align-items:center;justify-content:center;padding:24px}.card{width:100%;max-width:380px;background:#141821;border:1px solid rgba(255,255,255,0.1);border-radius:5px;padding:28px 24px;text-align:center}.badge{width:52px;height:52px;margin:0 auto 16px;border-radius:5px;display:flex;align-items:center;justify-content:center;background:${accent}22;color:${accent}}h1{font-size:19px;font-weight:700;margin-bottom:8px}p{font-size:13px;line-height:1.6;color:#9ca3af}</style></head><body><div class="card"><div class="badge">${icon}</div><h1>${opts.title}</h1><p>${opts.body}</p></div></body></html>`;
}

/**
 * Handles PayPal's mobile/browser redirect after QR approval (`/payment/success?token=...`).
 * Auto-captures the approved order server-side so the Desktop/Web modal unlocks
 * automatically on its next poll without needing a manual "Verify & Unlock" click.
 */
export async function handlePayPalSuccessRedirect(
  req: import('express').Request,
  res: import('express').Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const orderId = typeof req.query.token === 'string' ? req.query.token.trim() : '';

  if (!orderId) {
    res.send(
      renderPaymentReturnHtml({
        ok: true,
        title: 'Return to Companion',
        body: 'You can close this page and return to Companion.',
      })
    );
    return;
  }

  try {
    const dbPurchase = await repository.findPurchaseByPayPalOrderId(orderId);
    const memMeta = pendingOrderMeta.get(orderId);
    const userId = memMeta?.userId || dbPurchase?.userId;
    const postId = memMeta?.postId || dbPurchase?.postId;
    const expectedAmount = memMeta?.expectedAmount ?? dbPurchase?.expectedAmount;
    const couponCode = memMeta?.couponCode || dbPurchase?.couponCode;

    if (dbPurchase?.status === 'completed') {
      res.send(
        renderPaymentReturnHtml({
          ok: true,
          title: 'Payment Confirmed',
          body: 'Your edition is already unlocked in Companion. You can safely close this page.',
        })
      );
      return;
    }

    if (userId && postId && typeof expectedAmount === 'number') {
      const capture = await capturePayPalCheckoutOrder({
        orderId,
        expectedAmount,
        postId,
        userId,
      });

      if (capture.verified) {
        await repository.upsertPurchaseAndTransaction({
          userId,
          postId,
          amount: expectedAmount,
          currency: capture.currency,
          status: 'completed',
          paypalOrderId: orderId,
          paypalCaptureId: capture.captureId,
          payerEmail: capture.payerEmail || null,
          payerName: capture.payerName || null,
          note: couponCode ? `Coupon ${couponCode}` : 'QR PayPal Checkout',
          rawPayload: capture.raw,
        });
        if (couponCode) {
          await incrementCouponUse(couponCode);
        }
        pendingOrderMeta.delete(orderId);

        res.send(
          renderPaymentReturnHtml({
            ok: true,
            title: 'Payment Confirmed',
            body: 'Your product is now unlocked in Companion. You can safely close this page.',
          })
        );
        return;
      }
    }

    res.send(
      renderPaymentReturnHtml({
        ok: true,
        title: 'Payment Approved',
        body: 'Return to Companion and tap Verify &amp; Unlock if your product does not open automatically.',
      })
    );
  } catch (err) {
    logger.error('paypal.return_capture.failed', { err, orderId });
    res.send(
      renderPaymentReturnHtml({
        ok: true,
        title: 'Payment Received',
        body: 'Return to Companion and tap Verify &amp; Unlock to finish opening your product.',
      })
    );
  }
}

export function handlePayPalCancelRedirect(
  _req: import('express').Request,
  res: import('express').Response
): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(
    renderPaymentReturnHtml({
      ok: false,
      title: 'Payment Cancelled',
      body: 'No charge was made. You can close this page and return to Companion.',
    })
  );
}
