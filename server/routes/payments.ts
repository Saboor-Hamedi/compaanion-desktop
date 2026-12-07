import crypto from 'node:crypto';
import { Router } from 'express';
import { getAppBaseUrl, getPayPalConfig } from '../config/env.ts';
import { repository } from '../db/repository.ts';
import { incrementCouponUse, validateCoupon } from '../services/coupons.ts';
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

    const orderMeta = pendingOrderMeta.get(orderId);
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
    console.error('POST /api/payments/paypal/capture-order error:', err);
    res.status(400).json({
      success: false,
      error: err instanceof Error ? err.message : 'Failed to verify PayPal payment.',
    });
  }
});

/** Allows the QR checkout modal to poll whether a phone/webhook payment unlocked the post. */
paymentsRouter.get('/paypal/order-status/:postId', requireAuth, async (req, res) => {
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
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('POST /api/payments/paypal/webhook error:', err);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});
