import { Router } from 'express';
import { getAppBaseUrl } from '../config/env.ts';
import { repository } from '../db/repository.ts';
import {
  capturePayPalCheckoutOrder,
  createPayPalCheckoutOrder,
} from '../services/paypal.ts';
import { requireAuth } from '../services/session.ts';

export const paymentsRouter = Router();

paymentsRouter.post('/paypal/create-order', requireAuth, async (req, res) => {
  try {
    const postId = String(req.body?.postId || '').trim();
    const payerEmail = req.body?.payerEmail ? String(req.body.payerEmail).trim() : null;
    const payerName = req.body?.payerName ? String(req.body.payerName).trim() : null;
    const note = req.body?.note ? String(req.body.note).trim() : null;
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

    const baseUrl = getAppBaseUrl(req.get('host'), req.protocol);
    const returnUrl = `${baseUrl}/payment/success?postId=${encodeURIComponent(postId)}`;
    const cancelUrl = `${baseUrl}/payment/cancel?postId=${encodeURIComponent(postId)}`;

    const order = await createPayPalCheckoutOrder({
      amount: post.price,
      currency: 'USD',
      description: `Companion Post: ${post.title}`,
      referenceId: `${postId}:${userId}`,
      postId,
      userId,
      returnUrl,
      cancelUrl,
    });

    await repository.upsertPurchaseAndTransaction({
      userId,
      postId,
      amount: post.price,
      currency: 'USD',
      status: 'pending',
      paypalOrderId: order.orderId,
      payerEmail,
      payerName,
      note,
      rawPayload: order.raw,
    });

    res.json({
      success: true,
      orderId: order.orderId,
      approvalUrl: order.approvalUrl,
      mode: order.mode,
      amount: post.price,
      currency: 'USD',
    });
  } catch (err) {
    console.error('POST /api/payments/paypal/create-order error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to create PayPal order.',
    });
  }
});

paymentsRouter.post('/paypal/capture-order', requireAuth, async (req, res) => {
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

    const capture = await capturePayPalCheckoutOrder({
      orderId,
      expectedAmount: post.price,
      postId,
      userId,
      payerEmail,
      payerName,
    });

    await repository.upsertPurchaseAndTransaction({
      userId,
      postId,
      amount: post.price,
      currency: capture.currency,
      status: 'completed',
      paypalOrderId: orderId,
      paypalCaptureId: capture.captureId,
      payerEmail: capture.payerEmail || null,
      payerName: capture.payerName || null,
      note,
      rawPayload: capture.raw,
    });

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
