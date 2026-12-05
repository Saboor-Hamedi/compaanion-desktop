import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, Lock, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { api } from '../../services/api.ts';
import { isTauriRuntime, openExternalLink } from '../../services/desktop.ts';
import type { Post } from '../../types/index.ts';
import { formatPrice } from '../../utils/format.ts';

interface PayPalCheckoutModalProps {
  open: boolean;
  post: Post | null;
  onClose: () => void;
  onUnlocked: (postId: string) => void;
  onRequireAuth: () => void;
}

export function PayPalCheckoutModal({
  open,
  post,
  onClose,
  onUnlocked,
  onRequireAuth,
}: PayPalCheckoutModalProps) {
  const { user, systemStatus } = useAuth();
  const { notify } = useNotifications();

  const [payerName, setPayerName] = useState(user?.fullName || '');
  const [payerEmail, setPayerEmail] = useState(user?.email || '');
  const [step, setStep] = useState<'form' | 'authorize' | 'success'>('form');
  const [orderId, setOrderId] = useState('');
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [orderMode, setOrderMode] = useState<'live' | 'sandbox' | 'preview'>('preview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open || !post) return null;

  const resetAndClose = () => {
    setStep('form');
    setOrderId('');
    setApprovalUrl(null);
    setError('');
    setLoading(false);
    onClose();
  };

  if (!user) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        onClick={resetAndClose}
      >
        <div
          className="w-full max-w-md rounded-xl border p-6 shadow-xl"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between">
            <h3 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              Sign in to unlock with PayPal
            </h3>
            <button
              type="button"
              onClick={resetAndClose}
              className="cursor-pointer p-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Your PayPal purchase is tied to your Companion account so you retain permanent access across sessions and devices.
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={resetAndClose}
              className="cursor-pointer rounded-md border px-4 py-2 text-xs font-semibold"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                resetAndClose();
                onRequireAuth();
              }}
              className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
            >
              Sign In or Register
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (payerName || user.fullName).trim();
    const cleanEmail = (payerEmail || user.email).trim();
    if (!cleanName || !cleanEmail) {
      setError('Please enter your name and PayPal email address.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.createPayPalOrder({
        postId: post.id,
        payerName: cleanName,
        payerEmail: cleanEmail,
      });
      setOrderId(res.orderId);
      setApprovalUrl(res.approvalUrl);
      setOrderMode(res.mode);
      setStep('authorize');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize PayPal checkout.');
    } finally {
      setLoading(false);
    }
  };

  const handleCaptureOrder = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.capturePayPalOrder({
        orderId,
        postId: post.id,
        payerName: (payerName || user.fullName).trim(),
        payerEmail: (payerEmail || user.email).trim(),
      });
      if (!res.verified) {
        throw new Error('Payment could not be verified yet.');
      }
      setStep('success');
      onUnlocked(post.id);
      notify('Purchase unlocked', `You now have full access to "${post.title}".`, 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Please complete approval on PayPal before verifying.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paypal-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border p-6 shadow-xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--border-hairline)' }}>
          <div className="flex items-center gap-2.5">
            <span
              className="rounded px-2.5 py-1 text-xs font-bold tracking-wide text-white"
              style={{ backgroundColor: 'var(--paypal-blue)' }}
            >
              PayPal
            </span>
            <h3
              id="paypal-modal-title"
              className="text-sm font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              Secure Article Checkout
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close checkout"
            onClick={resetAndClose}
            className="cursor-pointer rounded-md p-1 transition-opacity hover:opacity-70"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Order summary */}
        <div
          className="mt-4 flex items-center justify-between gap-4 rounded-lg border p-4"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="min-w-0">
            <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Permanent edition unlock · {post.author}
            </p>
            <p
              className="mt-1 truncate font-serif text-base font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {post.title}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-mono text-xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(post.price)}
            </p>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              USD one-time
            </p>
          </div>
        </div>

        {step === 'form' && (
          <form onSubmit={handleCreateOrder} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Full Name
              </label>
              <input
                type="text"
                required
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="Your full name"
                className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none focus:ring-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                PayPal Email
              </label>
              <input
                type="email"
                required
                value={payerEmail}
                onChange={(e) => setPayerEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none focus:ring-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {error && (
              <p className="text-xs font-medium" style={{ color: 'var(--status-error)' }}>
                {error}
              </p>
            )}

            <div className="flex items-start gap-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {systemStatus?.paypalMode === 'live'
                  ? 'Live PayPal REST v2 verification enabled. Your payment is verified server-side and recorded in your account.'
                  : systemStatus?.paypalMode === 'sandbox'
                  ? 'PayPal Sandbox mode enabled. Authorize the order in PayPal Sandbox, then verify to unlock.'
                  : `Preview PayPal Checkout active (handle: paypal.me/${systemStatus?.paypalMeHandle || 'saboor10'}). Add PAYPAL_CLIENT_ID & PAYPAL_CLIENT_SECRET in server environment for live billing.`}
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: 'var(--paypal-blue)' }}
            >
              <Lock className="h-4 w-4" />
              <span>{loading ? 'Creating PayPal Order…' : `Continue to PayPal (${formatPrice(post.price)})`}</span>
            </button>
          </form>
        )}

        {step === 'authorize' && (
          <div className="mt-5 space-y-4">
            <div
              className="rounded-lg border p-4 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <p className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                Order ID: {orderId}
              </p>
              <p className="mt-2 leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                {approvalUrl
                  ? 'Step 1: Open the secure PayPal authorization page below and approve your payment. Step 2: Return here and click Verify & Unlock.'
                  : 'Your checkout order has been issued by the server in Preview Sandbox mode. Click below to capture and record the transaction in your library.'}
              </p>
              {approvalUrl && (
                <a
                  href={approvalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (isTauriRuntime()) {
                      e.preventDefault();
                      void openExternalLink(approvalUrl);
                    }
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-4"
                  style={{ color: 'var(--paypal-blue)' }}
                >
                  <span>Open PayPal Checkout</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {error && (
              <p className="text-xs font-medium" style={{ color: 'var(--status-error)' }}>
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setStep('form')}
                disabled={loading}
                className="cursor-pointer rounded-md border px-4 py-2.5 text-xs font-semibold"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleCaptureOrder}
                disabled={loading}
                className="flex cursor-pointer items-center gap-2 rounded-md px-5 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: 'var(--paypal-blue)' }}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {loading
                    ? 'Verifying Payment…'
                    : orderMode === 'preview'
                    ? 'Confirm Preview Payment & Unlock'
                    : 'Verify PayPal Payment & Unlock'}
                </span>
              </button>
            </div>
          </div>
        )}

        {step === 'success' && (
          <div className="mt-6 flex flex-col items-center py-4 text-center">
            <CheckCircle2 className="h-12 w-12" style={{ color: 'var(--status-success)' }} />
            <h4 className="mt-3 font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              Edition Unlocked
            </h4>
            <p className="mt-1.5 max-w-sm text-sm" style={{ color: 'var(--text-secondary)' }}>
              Your PayPal order <span className="font-mono">{orderId}</span> has been captured and verified. Enjoy uninterrupted reading.
            </p>
            <button
              type="button"
              onClick={resetAndClose}
              className="mt-6 cursor-pointer rounded-md px-5 py-2.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
            >
              Read Full Article
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
