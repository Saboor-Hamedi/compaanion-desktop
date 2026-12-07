import React, { useEffect, useState } from 'react';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { api } from '../../services/api.ts';
import type { PromoCoupon } from '../../types/index.ts';
import { isAdmin } from '../../utils/roles.ts';

export function AdminCouponsPanel() {
  const { user } = useAuth();
  const { notify } = useNotifications();
  const [coupons, setCoupons] = useState<PromoCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [discountPercent, setDiscountPercent] = useState('50');
  const [maxUses, setMaxUses] = useState('');
  const [creating, setCreating] = useState(false);

  const userIsAdmin = isAdmin(user);

  const load = async () => {
    if (!userIsAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.adminListCoupons();
      setCoupons(res.coupons);
    } catch {
      setCoupons([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (userIsAdmin) {
      void load();
    }
  }, [userIsAdmin]);

  if (!userIsAdmin) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setCreating(true);
    try {
      const res = await api.adminCreateCoupon({
        code: code.trim().toUpperCase(),
        discountPercent: Number(discountPercent) || 50,
        maxUses: maxUses.trim() ? Number(maxUses) : null,
      });
      setCoupons((prev) => [res.coupon, ...prev]);
      setCode('');
      setMaxUses('');
      notify('Promo code created', `${res.coupon.code} (${res.coupon.discountPercent}% off) is now live.`, 'success');
    } catch (err) {
      notify(
        'Could not create coupon',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string, couponCode: string) => {
    try {
      await api.adminDeleteCoupon(id);
      setCoupons((prev) => prev.filter((c) => c.id !== id));
      notify('Promo code removed', `${couponCode} has been deactivated.`, 'info');
    } catch (err) {
      notify('Delete failed', err instanceof Error ? err.message : '', 'error');
    }
  };

  return (
    <section
      className="bento-tile p-6"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="flex items-center gap-2">
        <Tag className="h-4 w-4" style={{ color: 'var(--accent-brand)' }} />
        <h3 className="font-serif text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
          Promo &amp; Discount Codes
        </h3>
      </div>
      <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
        Create percentage discounts (e.g. LAUNCH50) or 100%-off reviewer codes validated server-side during PayPal checkout.
      </p>

      <form onSubmit={handleCreate} className="mt-4 flex flex-wrap items-end gap-2.5">
        <div className="min-w-[140px] flex-1">
          <label className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Code
          </label>
          <input
            type="text"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="LAUNCH50"
            className="mt-1 w-full rounded-md border px-3 py-1.5 font-mono text-xs uppercase outline-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <div className="w-24">
          <label className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Off (%)
          </label>
          <input
            type="number"
            min={1}
            max={100}
            required
            value={discountPercent}
            onChange={(e) => setDiscountPercent(e.target.value)}
            className="mt-1 w-full rounded-md border px-2.5 py-1.5 font-mono text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <div className="w-28">
          <label className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Max uses
          </label>
          <input
            type="number"
            min={1}
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
            placeholder="Unlimited"
            className="mt-1 w-full rounded-md border px-2.5 py-1.5 font-mono text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-3.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{creating ? 'Adding…' : 'Create'}</span>
        </button>
      </form>

      {loading ? (
        <p className="mt-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
          Loading promo codes…
        </p>
      ) : coupons.length === 0 ? (
        <p className="mt-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
          No promo codes created yet.
        </p>
      ) : (
        <div className="mt-4 divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
          {coupons.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <span
                  className="rounded border px-2 py-0.5 font-mono font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {c.code}
                </span>
                <span style={{ color: 'var(--status-success)' }} className="font-semibold">
                  {c.discountPercent}% off
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {c.usesCount}
                  {c.maxUses ? ` / ${c.maxUses}` : ''} uses
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleDelete(c.id, c.code)}
                aria-label={`Delete coupon ${c.code}`}
                className="cursor-pointer p-1 hover:opacity-75"
                style={{ color: 'var(--status-error)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
