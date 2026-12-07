import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { getPayPalConfig, useSupabaseEdgeFunctions } from '../config/env.ts';
import { invokeSupabaseEdgeFunction } from '../db/supabase.ts';

interface PendingPreviewOrder {
  orderId: string;
  amount: number;
  currency: string;
  postId: string;
  userId: string;
  createdAt: number;
}

const previewOrders = new Map<string, PendingPreviewOrder>();

async function getPayPalAccessToken(): Promise<string> {
  const cfg = getPayPalConfig();
  if (!cfg.configured) {
    throw new Error('PayPal credentials are not configured.');
  }

  const credentials = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const res = await fetch(`${cfg.baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PayPal authentication failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('PayPal did not return an access token.');
  }
  return data.access_token;
}

export async function createPayPalCheckoutOrder(params: {
  amount: number;
  currency?: string;
  description: string;
  referenceId: string;
  postId: string;
  userId: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{
  orderId: string;
  approvalUrl: string | null;
  mode: 'live' | 'sandbox' | 'preview';
  raw: unknown;
}> {
  const currency = params.currency || 'USD';
  const cfg = getPayPalConfig();

  // Option 1: Supabase Edge Function bridge (matches React Native production setup)
  if (useSupabaseEdgeFunctions()) {
    const { data, error } = await invokeSupabaseEdgeFunction<{
      orderId?: string;
      approvalUrl?: string;
      raw?: unknown;
    }>('companion-paypal', {
      action: 'create',
      amount: params.amount,
      currency,
      description: params.description.slice(0, 127),
      referenceId: params.referenceId.slice(0, 127),
      returnUrl: params.returnUrl,
      cancelUrl: params.cancelUrl,
    });
    if (error || !data?.orderId) {
      throw new Error(error || 'PayPal Edge Function failed to create order.');
    }
    return {
      orderId: String(data.orderId),
      approvalUrl: data.approvalUrl ? String(data.approvalUrl) : null,
      mode: cfg.mode,
      raw: data.raw ?? data,
    };
  }

  // Option 2: Direct PayPal REST API v2
  if (cfg.configured) {
    const accessToken = await getPayPalAccessToken();
    const res = await fetch(`${cfg.baseUrl}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: params.referenceId.slice(0, 127),
            description: params.description.slice(0, 127),
            amount: {
              currency_code: currency,
              value: params.amount.toFixed(2),
            },
          },
        ],
        application_context: {
          brand_name: 'Companion',
          user_action: 'PAY_NOW',
          return_url: params.returnUrl,
          cancel_url: params.cancelUrl,
        },
      }),
    });

    const data = (await res.json()) as {
      id?: string;
      message?: string;
      links?: Array<{ rel?: string; href?: string }>;
    };
    if (!res.ok || !data.id) {
      throw new Error(data.message || `PayPal create order failed (${res.status})`);
    }

    const approveLink =
      data.links?.find((link) => link.rel === 'approve')?.href ?? null;
    return {
      orderId: data.id,
      approvalUrl: approveLink,
      mode: cfg.mode,
      raw: data,
    };
  }

  // Option 3: Preview Sandbox Checkout (before PayPal credentials are added)
  const orderId = `PP-PREVIEW-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  previewOrders.set(orderId, {
    orderId,
    amount: params.amount,
    currency,
    postId: params.postId,
    userId: params.userId,
    createdAt: Date.now(),
  });

  return {
    orderId,
    approvalUrl: null,
    mode: 'preview',
    raw: {
      id: orderId,
      status: 'CREATED',
      mode: 'preview',
      amount: params.amount.toFixed(2),
      currency,
    },
  };
}

export async function capturePayPalCheckoutOrder(params: {
  orderId: string;
  expectedAmount: number;
  postId: string;
  userId: string;
  payerEmail?: string;
  payerName?: string;
}): Promise<{
  verified: boolean;
  pendingApproval?: boolean;
  message?: string;
  captureId: string;
  status: string;
  currency: string;
  payerEmail?: string;
  payerName?: string;
  raw: unknown;
}> {
  const cfg = getPayPalConfig();

  // Option 1: Supabase Edge Function bridge
  if (useSupabaseEdgeFunctions()) {
    const { data, error } = await invokeSupabaseEdgeFunction<{
      verified?: boolean;
      captureId?: string;
      status?: string;
      currency?: string;
      payerEmail?: string;
      payerName?: string;
      raw?: unknown;
    }>('companion-paypal', {
      action: 'capture',
      orderId: params.orderId,
      expectedAmount: params.expectedAmount,
    });
    if (error || !data?.verified) {
      const msg =
        error || 'Complete approval in PayPal first, then tap Verify & Unlock.';
      const isPendingApproval =
        /not been approved|not been completed|order_not_approved|payer_action_required|finish paying|finish checkout/i.test(
          msg
        );
      if (isPendingApproval) {
        return {
          verified: false,
          pendingApproval: true,
          message: 'Complete approval in PayPal first, then tap Verify & Unlock.',
          captureId: '',
          status: 'PENDING_APPROVAL',
          currency: 'USD',
          raw: data ?? null,
        };
      }
      throw new Error(msg);
    }
    return {
      verified: true,
      captureId: String(data.captureId || ''),
      status: String(data.status || 'COMPLETED'),
      currency: String(data.currency || 'USD'),
      payerEmail: data.payerEmail || params.payerEmail,
      payerName: data.payerName || params.payerName,
      raw: data.raw ?? data,
    };
  }

  // Option 2: Direct PayPal REST API v2 capture & server-side amount verification
  if (cfg.configured && !params.orderId.startsWith('PP-PREVIEW-')) {
    const accessToken = await getPayPalAccessToken();
    const res = await fetch(
      `${cfg.baseUrl}/v2/checkout/orders/${encodeURIComponent(params.orderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const data = (await res.json()) as {
      status?: string;
      message?: string;
      payer?: {
        email_address?: string;
        name?: { given_name?: string; surname?: string };
      };
      purchase_units?: Array<{
        payments?: {
          captures?: Array<{
            id?: string;
            status?: string;
            amount?: { value?: string; currency_code?: string };
          }>;
        };
      }>;
    };

    if (!res.ok) {
      const msg = data.message || `PayPal capture failed (${res.status})`;
      if (res.status === 422 || /not_approved|payer_action_required|approved/i.test(msg)) {
        return {
          verified: false,
          pendingApproval: true,
          message: 'Complete approval in PayPal first, then tap Verify & Unlock.',
          captureId: '',
          status: 'PENDING_APPROVAL',
          currency: 'USD',
          raw: data,
        };
      }
      throw new Error(msg);
    }

    const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
    const capturedValue = parseFloat(capture?.amount?.value || '0');
    const isCompleted = data.status === 'COMPLETED' || capture?.status === 'COMPLETED';
    const amountValid = Math.abs(capturedValue - params.expectedAmount) < 0.01;

    if (!isCompleted || !amountValid) {
      throw new Error('PayPal capture amount or completion status could not be verified.');
    }

    const payerName = data.payer?.name
      ? `${data.payer.name.given_name || ''} ${data.payer.name.surname || ''}`.trim()
      : params.payerName;

    return {
      verified: true,
      captureId: capture?.id || `CAP-${params.orderId}`,
      status: 'COMPLETED',
      currency: capture?.amount?.currency_code || 'USD',
      payerEmail: data.payer?.email_address || params.payerEmail,
      payerName,
      raw: data,
    };
  }

  // Option 3: Preview Sandbox order verification (only accepts real server-issued preview orders)
  const pending = previewOrders.get(params.orderId);
  if (
    !pending ||
    pending.postId !== params.postId ||
    pending.userId !== params.userId ||
    Math.abs(pending.amount - params.expectedAmount) > 0.01
  ) {
    throw new Error('Order could not be verified. Please start a fresh checkout.');
  }

  previewOrders.delete(params.orderId);
  const captureId = `CAP-PREVIEW-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  return {
    verified: true,
    captureId,
    status: 'COMPLETED',
    currency: pending.currency,
    payerEmail: params.payerEmail,
    payerName: params.payerName,
    raw: {
      id: params.orderId,
      captureId,
      status: 'COMPLETED',
      mode: 'preview',
      amount: pending.amount.toFixed(2),
      currency: pending.currency,
    },
  };
}

/**
 * Generates an ISO-standard QR code Data URL (PNG) locally with zero external
 * tracking APIs so buyers can scan with their phone camera or PayPal app.
 */
export async function generatePayPalQrDataUrl(targetUrl: string): Promise<string | null> {
  const clean = String(targetUrl || '').trim();
  if (!clean.startsWith('https://') && !clean.startsWith('http://')) return null;
  try {
    return await QRCode.toDataURL(clean, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 240,
      color: {
        dark: '#003087',
        light: '#FFFFFF',
      },
    });
  } catch {
    return null;
  }
}

/**
 * Verifies a PayPal webhook signature using PayPal's official
 * `/v1/notifications/verify-webhook-signature` endpoint.
 */
export async function verifyPayPalWebhookSignature(
  headers: Record<string, string | string[] | undefined>,
  webhookEvent: unknown
): Promise<boolean> {
  const cfg = getPayPalConfig();
  if (!cfg.configured || !cfg.webhookId) {
    // Reject unverified webhooks in live mode; allow sandbox/preview testing only when unconfigured
    return cfg.mode !== 'live' && !cfg.configured;
  }

  const getHeader = (name: string): string => {
    const val = headers[name.toLowerCase()];
    return Array.isArray(val) ? val[0] || '' : String(val || '');
  };

  const transmissionId = getHeader('paypal-transmission-id');
  const transmissionTime = getHeader('paypal-transmission-time');
  const certUrl = getHeader('paypal-cert-url');
  const authAlgo = getHeader('paypal-auth-algo');
  const transmissionSig = getHeader('paypal-transmission-sig');

  if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig) {
    return false;
  }

  const accessToken = await getPayPalAccessToken();
  const res = await fetch(`${cfg.baseUrl}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      auth_algo: authAlgo,
      cert_url: certUrl,
      transmission_id: transmissionId,
      transmission_sig: transmissionSig,
      transmission_time: transmissionTime,
      webhook_id: cfg.webhookId,
      webhook_event: webhookEvent,
    }),
  });

  if (!res.ok) return false;
  const data = (await res.json()) as { verification_status?: string };
  return data.verification_status === 'SUCCESS';
}
