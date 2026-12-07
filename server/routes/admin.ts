import { Router } from 'express';
import { repository } from '../db/repository.ts';
import { createCoupon, deleteCoupon, listCoupons } from '../services/coupons.ts';
import { requirePermission } from '../services/rbac.ts';
import { requireAuth } from '../services/session.ts';
import type { UserRole } from '../../src/types/index.ts';

export const adminRouter = Router();

const ALLOWED_ROLES: UserRole[] = ['admin', 'manager', 'reader'];

adminRouter.get('/users', requireAuth, requirePermission('users:read'), async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const users = await repository.listUsers(search);
    res.json({ users });
  } catch (err) {
    console.error('GET /api/admin/users error:', err);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

adminRouter.patch('/users', requireAuth, requirePermission('users:manage'), async (req, res) => {
  try {
    const targetUserId = String(req.body?.targetUserId || '').trim();
    const nextRole = String(req.body?.role || '').toLowerCase().trim() as UserRole;

    if (!targetUserId || !ALLOWED_ROLES.includes(nextRole)) {
      res.status(400).json({ error: 'Please select a valid user and role.' });
      return;
    }

    if (req.authUser!.id === targetUserId && nextRole !== 'admin') {
      res.status(400).json({ error: 'You cannot demote your own admin account.' });
      return;
    }

    const updated = await repository.updateUserRole(targetUserId, nextRole);
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ success: true, user: updated });
  } catch (err) {
    console.error('PATCH /api/admin/users error:', err);
    res.status(500).json({ error: 'Could not update user role right now.' });
  }
});

adminRouter.get('/analytics', requireAuth, requirePermission('analytics:read'), async (_req, res) => {
  try {
    const analytics = await repository.getAdminAnalytics();
    res.json(analytics);
  } catch (err) {
    console.error('GET /api/admin/analytics error:', err);
    res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

adminRouter.get('/coupons', requireAuth, requirePermission('users:manage'), async (req, res) => {
  if (req.authUser?.role !== 'admin') {
    res.status(403).json({ error: 'Only administrators can manage promo codes.' });
    return;
  }
  try {
    const coupons = await listCoupons();
    res.json({ coupons });
  } catch (err) {
    console.error('GET /api/admin/coupons error:', err);
    res.status(500).json({ error: 'Failed to load promo coupons.' });
  }
});

adminRouter.post('/coupons', requireAuth, requirePermission('users:manage'), async (req, res) => {
  if (req.authUser?.role !== 'admin') {
    res.status(403).json({ error: 'Only administrators can create promo codes.' });
    return;
  }
  try {
    const coupon = await createCoupon({
      code: String(req.body?.code || ''),
      discountPercent: Number(req.body?.discountPercent),
      maxUses: req.body?.maxUses ? Number(req.body.maxUses) : null,
      expiresAt: req.body?.expiresAt ? String(req.body.expiresAt) : null,
      createdBy: req.authUser!.id,
    });
    res.status(201).json({ success: true, coupon });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to create promo coupon.',
    });
  }
});

adminRouter.delete('/coupons/:id', requireAuth, requirePermission('users:manage'), async (req, res) => {
  if (req.authUser?.role !== 'admin') {
    res.status(403).json({ error: 'Only administrators can delete promo codes.' });
    return;
  }
  try {
    const removed = await deleteCoupon(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/admin/coupons/:id error:', err);
    res.status(500).json({ error: 'Unable to delete promo coupon.' });
  }
});
