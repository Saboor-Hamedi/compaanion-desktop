import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, Lock, ShieldCheck, Tag, X } from 'lucide-react';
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
  const { user } = useAuth();
  const { notify } = useNotifications();

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const [orderId, setOrderId] = useState('');
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [orderMode, setOrderMode] = useState<'live' | 'sandbox' | 'preview'>('preview');
  const [chargedAmount, setChargedAmount] = useState<number>(0);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  const resetAndClose = useCallback(() => {
    setOrderId('');
    setApprovalUrl(null);
    setQrCodeDataUrl(null);
    setCouponInput('');
    setAppliedCoupon(null);
    setError('');
    setCreatingOrder(false);
    setVerifying(false);
    onClose();
  }, [onClose]);

  const initializeOrder = useCallback(
    async (couponCode?: string) => {
      if (!post || !user) return;
      setCreatingOrder(true);
      setError('');
      try {
        const res = await api.createPayPalOrder({
          postId: post.id,
          payerName: user.fullName || 'Companion Member',
          payerEmail: user.email || '',
          couponCode,
        });
        setOrderId(res.orderId);
        setChargedAmount(res.amount);

        if (res.unlockedFree) {
          onUnlocked(post.id);
          notify('Unlocked with promo code', `You now have full access to "${post.title}".`, 'success');
          resetAndClose();
          return;
        }

        setApprovalUrl(res.approvalUrl);
        setQrCodeDataUrl(res.qrCodeDataUrl);
        setOrderMode(res.mode);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to initialize PayPal checkout.');
      } finally {
        setCreatingOrder(false);
      }
    },
    [notify, onUnlocked, post, resetAndClose, user]
  );

  // Auto-generate the PayPal order + QR code as soon as the modal opens
  useEffect(() => {
    if (!open || !post || !user) return;
    setAppliedCoupon(null);
    setCouponInput('');
    setOrderId('');
    setApprovalUrl(null);
    setQrCodeDataUrl(null);
    setChargedAmount(post.price);
    void initializeOrder(undefined);
  }, [open, post?.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close cleanly on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resetAndClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, resetAndClose]);

  // Auto-poll every 4s while the QR code is shown so phone-scanned payments unlock automatically
  useEffect(() => {
    if (!open || !post || !user || !orderId || orderMode === 'preview') return;
    let active = true;
    const timer = setInterval(() => {
      api
        .checkPayPalOrderStatus(post.id)
        .then((res) => {
          if (active && res.unlocked) {
            onUnlocked(post.id);
            notify('Purchase unlocked', `Payment received for "${post.title}".`, 'success');
            resetAndClose();
          }
        })
        .catch(() => {});
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, post, user, orderId, orderMode, onUnlocked, notify, resetAndClose]);

  if (!open || !post) return null;

  const displayPrice = appliedCoupon?.valid ? appliedCoupon.finalPrice : post.price;
  const isFreeWithPromo = Boolean(appliedCoupon?.valid && appliedCoupon.finalPrice <= 0);

  if (!user) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        onClick={resetAndClose}
      >
        <div
          className="bento-view-enter w-full max-w-[340px] rounded-[5px] border p-5 shadow-xl"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Sign in to unlock
            </h3>
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="Close"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Sign in so your purchase stays linked to your Companion account across all devices.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="h-8 cursor-pointer rounded-[5px] border px-3 text-xs font-semibold transition-colors hover:bg-[var(--bg-muted)]"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                resetAndClose();
                onRequireAuth();
              }}
              className="h-8 cursor-pointer rounded-[5px] px-3.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
            >
              Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleApplyCoupon = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = couponInput.trim().toUpperCase();
    if (!cleaned) return;
    setValidatingCoupon(true);
    setError('');
    try {
      const res = await api.validateCoupon(post.id, cleaned);
      if (res.valid) {
        setAppliedCoupon(res);
        setCouponInput(res.code);
        if (res.finalPrice > 0) {
          void initializeOrder(res.code);
        }
      } else {
        setAppliedCoupon(null);
        setError(res.reason || 'Invalid or expired promo code.');
      }
    } catch (err) {
      setAppliedCoupon(null);
      setError(err instanceof Error ? err.message : 'Unable to validate promo code.');
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setError('');
    void initializeOrder(undefined);
  };

  const handleUnlockFreeWithPromo = async () => {
    if (!appliedCoupon?.valid) return;
    await initializeOrder(appliedCoupon.code);
  };

  const handleCaptureOrder = async () => {
    if (!orderId) return;
    setVerifying(true);
    setError('');
    try {
      const res = (await api.capturePayPalOrder({
        orderId,
        postId: post.id,
        payerName: user.fullName || 'Companion Member',
        payerEmail: user.email || '',
      })) as { verified: boolean; error?: string };
      if (!res.verified) {
        setError(res.error || 'Complete approval in PayPal first, then tap Verify & Unlock.');
        return;
      }
      onUnlocked(post.id);
      notify('Purchase unlocked', `You now have full access to "${post.title}".`, 'success');
      resetAndClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Please complete approval on PayPal before verifying.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paypal-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={resetAndClose}
    >
      <div
        className="bento-view-enter w-full max-w-[356px] overflow-hidden rounded-[5px] border p-5 shadow-xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal top bar */}
        <div className="flex items-center justify-between gap-2">
          <span
            id="paypal-modal-title"
            className="inline-flex items-center rounded-[5px] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white"
            style={{ backgroundColor: 'var(--paypal-blue)' }}
          >
            PayPal
          </span>
          <button
            type="button"
            aria-label="Close checkout"
            onClick={resetAndClose}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Title & Price */}
        <div className="mt-3 flex items-baseline justify-between gap-3">
          <p
            className="min-w-0 flex-1 line-clamp-2 font-serif text-[15px] font-semibold leading-snug"
            style={{ color: 'var(--text-primary)' }}
          >
            {post.title}
          </p>
          <div className="shrink-0 text-right">
            {appliedCoupon?.valid && (
              <span className="mr-1.5 font-mono text-[11px] line-through opacity-55" style={{ color: 'var(--text-secondary)' }}>
                {formatPrice(post.price)}
              </span>
            )}
            <span className="font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(isFreeWithPromo ? 0 : chargedAmount || displayPrice)}
            </span>
          </div>
        </div>

        {appliedCoupon?.valid && (
          <p className="mt-1 text-right font-mono text-[10px] font-semibold" style={{ color: 'var(--status-success)' }}>
            {appliedCoupon.discountPercent}% off · {appliedCoupon.code}
          </p>
        )}

        {/* Compact QR Code */}
        {!isFreeWithPromo && (
          <div
            className="mt-4 flex flex-col items-center rounded-[5px] py-4"
            style={{ backgroundColor: 'var(--bg-canvas)' }}
          >
            {creatingOrder ? (
              <div className="flex h-36 w-36 flex-col items-center justify-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Preparing QR…</span>
              </div>
            ) : qrCodeDataUrl ? (
              <div className="rounded-[5px] bg-white p-2">
                <img
                  src={qrCodeDataUrl}
                  alt="PayPal Checkout QR Code"
                  className="h-36 w-36"
                />
              </div>
            ) : null}

            <div className="mt-2.5 flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span>Scan to pay</span>
              {approvalUrl && !creatingOrder && (
                <>
                  <span aria-hidden="true">·</span>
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
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                    style={{ color: 'var(--paypal-blue)' }}
                  >
                    <span>Open PayPal</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              )}
            </div>
          </div>
        )}

        {/* Compact Promo code (optional) */}
        <form onSubmit={handleApplyCoupon} className="mt-3.5 flex items-center gap-1.5">
          <div className="relative flex-1">
            <Tag
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--text-secondary)' }}
            />
            <input
              type="text"
              value={couponInput}
              disabled={Boolean(appliedCoupon?.valid)}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="Promo code (optional)"
              aria-label="Promo code (optional)"
              className="h-8 w-full rounded-[5px] border pr-2.5 pl-8 font-mono text-[11px] uppercase outline-none disabled:opacity-60"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          {appliedCoupon?.valid ? (
            <button
              type="button"
              onClick={handleRemoveCoupon}
              className="h-8 cursor-pointer rounded-[5px] border px-2.5 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-muted)]"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
            >
              Remove
            </button>
          ) : (
            <button
              type="submit"
              disabled={validatingCoupon || !couponInput.trim()}
              className="h-8 cursor-pointer rounded-[5px] border px-3 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-45"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
            >
              {validatingCoupon ? '…' : 'Apply'}
            </button>
          )}
        </form>

        {error && (
          <p className="mt-2.5 text-[11px] font-medium" style={{ color: 'var(--status-error)' }}>
            {error}
          </p>
        )}

        {/* Primary Action */}
        {isFreeWithPromo ? (
          <button
            type="button"
            disabled={creatingOrder}
            onClick={() => void handleUnlockFreeWithPromo()}
            className="mt-3.5 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[5px] text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-55"
            style={{ backgroundColor: 'var(--status-success)' }}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{creatingOrder ? 'Unlocking…' : 'Unlock Free'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCaptureOrder}
            disabled={verifying || creatingOrder || !orderId}
            className="mt-3.5 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[5px] text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-55"
            style={{ backgroundColor: 'var(--paypal-blue)' }}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {verifying
                ? 'Verifying…'
                : orderMode === 'preview'
                ? 'Confirm & Unlock'
                : 'Verify & Unlock'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
