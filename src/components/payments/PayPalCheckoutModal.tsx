import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Lock, QrCode, ShieldCheck, Tag, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { api } from '../../services/api.ts';
import { isTauriRuntime, openExternalLink } from '../../services/desktop.ts';
import type { CouponValidationResult, Post } from '../../types/index.ts';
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
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const [step, setStep] = useState<'form' | 'authorize' | 'success'>('form');
  const [orderId, setOrderId] = useState('');
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [orderMode, setOrderMode] = useState<'live' | 'sandbox' | 'preview'>('preview');
  const [chargedAmount, setChargedAmount] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Auto-poll every 4s while the QR code is shown so phone-scanned payments unlock automatically
  useEffect(() => {
    if (!open || !post || step !== 'authorize' || orderMode === 'preview') return;
    let active = true;
    const timer = setInterval(() => {
      api
        .checkPayPalOrderStatus(post.id)
        .then((res) => {
          if (active && res.unlocked) {
            setStep('success');
            onUnlocked(post.id);
            notify('Purchase unlocked', `Payment received for "${post.title}".`, 'success');
          }
        })
        .catch(() => {});
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, post, step, orderMode, onUnlocked, notify]);

  if (!open || !post) return null;

  const displayPrice = appliedCoupon?.valid ? appliedCoupon.finalPrice : post.price;

  const resetAndClose = () => {
    setStep('form');
    setOrderId('');
    setApprovalUrl(null);
    setQrCodeDataUrl(null);
    setCouponInput('');
    setAppliedCoupon(null);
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

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setValidatingCoupon(true);
    setError('');
    try {
      const res = await api.validateCoupon(post.id, couponInput.trim());
      if (res.valid) {
        setAppliedCoupon(res);
        notify('Promo code applied', `${res.discountPercent}% off with ${res.code}.`, 'success');
      } else {
        setAppliedCoupon(null);
        setError(res.reason || 'Invalid promo code.');
      }
    } catch (err) {
      setAppliedCoupon(null);
      setError(err instanceof Error ? err.message : 'Unable to validate promo code.');
    } finally {
      setValidatingCoupon(false);
    }
  };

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
        couponCode: appliedCoupon?.valid ? appliedCoupon.code : undefined,
      });
      setOrderId(res.orderId);
      setChargedAmount(res.amount);

      if (res.unlockedFree) {
        setStep('success');
        onUnlocked(post.id);
        notify('Unlocked with promo code', `You now have full access to "${post.title}".`, 'success');
        return;
      }

      setApprovalUrl(res.approvalUrl);
      setQrCodeDataUrl(res.qrCodeDataUrl);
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
        className="bento-tile max-h-[92vh] w-full max-w-lg overflow-y-auto p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--border-hairline)' }}>
          <div className="flex items-center gap-2.5">
            <span
              className="rounded-full px-3 py-1 text-xs font-bold tracking-wide text-white"
              style={{ backgroundColor: 'var(--paypal-blue)' }}
            >
              PayPal
            </span>
            <h3
              id="paypal-modal-title"
              className="text-sm font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              Secure Checkout · QR &amp; Web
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
            {appliedCoupon?.valid && (
              <p className="font-mono text-xs line-through opacity-60" style={{ color: 'var(--text-secondary)' }}>
                {formatPrice(post.price)}
              </p>
            )}
            <p className="font-mono text-xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(step === 'authorize' || step === 'success' ? chargedAmount : displayPrice)}
            </p>
            <p className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {appliedCoupon?.valid ? `${appliedCoupon.discountPercent}% off · ${appliedCoupon.code}` : 'USD one-time'}
            </p>
          </div>
        </div>

        {step === 'form' && (
          <form onSubmit={handleCreateOrder} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm outline-none focus:ring-2"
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
                  className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm outline-none focus:ring-2"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            {/* Promo code */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                <Tag className="h-3.5 w-3.5" />
                <span>Promo code (optional)</span>
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="e.g. LAUNCH50"
                  className="flex-1 rounded-md border px-3 py-2 font-mono text-xs uppercase outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                {appliedCoupon?.valid ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                    }}
                    className="cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    disabled={validatingCoupon || !couponInput.trim()}
                    className="cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                  >
                    {validatingCoupon ? 'Checking…' : 'Apply'}
                  </button>
                )}
              </div>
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
                  ? 'Live PayPal REST v2 + QR Scan-to-Pay enabled. Payment is verified server-side and recorded in your account.'
                  : systemStatus?.paypalMode === 'sandbox'
                  ? 'PayPal Sandbox mode enabled. Scan the QR code with your phone or open PayPal Sandbox to approve, then verify.'
                  : `Preview Sandbox active (handle: paypal.me/${systemStatus?.paypalMeHandle || 'saboor10'}). Add live PayPal keys in .env when ready for real billing.`}
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: 'var(--paypal-blue)' }}
            >
              <Lock className="h-4 w-4" />
              <span>
                {loading
                  ? 'Creating Order…'
                  : displayPrice <= 0
                  ? 'Unlock Free with Promo Code'
                  : `Continue to PayPal & QR (${formatPrice(displayPrice)})`}
              </span>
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
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  Order ID: {orderId}
                </p>
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--paypal-blue)' }}
                >
                  {orderMode}
                </span>
              </div>

              {qrCodeDataUrl && (
                <div className="mt-4 flex flex-col items-center rounded-lg border bg-white p-4 text-center" style={{ borderColor: 'var(--border-hairline)' }}>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <QrCode className="h-4 w-4" style={{ color: '#003087' }} />
                    <span>Scan with your phone to pay via PayPal</span>
                  </div>
                  <img
                    src={qrCodeDataUrl}
                    alt="PayPal Checkout QR Code"
                    className="mt-2.5 h-44 w-44 rounded-md"
                  />
                  <p className="mt-2 text-[11px] text-slate-500">
                    {orderMode === 'preview'
                      ? 'Preview QR links to your PayPal.me handle. Live/Sandbox keys automatically generate live order QR codes.'
                      : 'Open your phone camera or PayPal app to scan & approve — unlocks automatically.'}
                  </p>
                </div>
              )}

              <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {approvalUrl
                  ? 'Or approve directly in your browser below, then click Verify & Unlock.'
                  : 'Preview mode active: click Confirm Preview Payment below to test the full unlock flow.'}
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
                  className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-4"
                  style={{ color: 'var(--paypal-blue)' }}
                >
                  <span>Open PayPal Checkout in Browser</span>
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
              Product Unlocked
            </h4>
            <p className="mt-1.5 max-w-sm text-sm" style={{ color: 'var(--text-secondary)' }}>
              Order <span className="font-mono">{orderId}</span> has been verified. Enjoy permanent access across all your devices.
            </p>
            <button
              type="button"
              onClick={resetAndClose}
              className="mt-6 cursor-pointer rounded-md px-5 py-2.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
            >
              Open Full Product
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
