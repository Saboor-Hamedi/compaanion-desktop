import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { isSupabaseConfigured } from '../config/env.ts';
import { repository } from '../db/repository.ts';
import { checkAuthRateLimit, clearAuthRateLimit } from '../services/rateLimit.ts';
import {
  extractBearerToken,
  requireAuth,
  revokeAllUserSessions,
  revokeSessionToken,
  signSessionToken,
} from '../services/session.ts';
import type { UserRole } from '../../src/types/index.ts';

export const authRouter = Router();

// Precomputed dummy bcrypt hash to keep response timing consistent when an account doesn't exist
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('companion-timing-guard', 10);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function getClientIp(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

authRouter.post('/register', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || '').trim();

    const rateKey = `register:${getClientIp(req)}`;
    const rate = checkAuthRateLimit(rateKey, { maxAttempts: 8, windowMs: 15 * 60 * 1000 });
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many registration attempts. Please try again in ${Math.ceil(rate.retryAfterSec / 60)} minutes.`,
      });
      return;
    }

    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'Please fill in your name, email, and password.' });
      return;
    }
    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Display name must be between 2 and 100 characters.' });
      return;
    }
    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    // Public self-registration ALWAYS creates a standard 'reader' role (never trusts client role)
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await repository.createProfile({
      email,
      passwordHash,
      fullName,
      role: 'reader',
    });

    const token = signSessionToken(user.id, user.role);
    res.status(201).json({ success: true, token, user });
  } catch (err) {
    const e = err as { code?: string };
    if (e?.code === '23505') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    console.error('POST /api/auth/register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Please enter both email and password.' });
      return;
    }

    const rateKey = `login:${getClientIp(req)}:${email}`;
    const rate = checkAuthRateLimit(rateKey, { maxAttempts: 8, windowMs: 15 * 60 * 1000 });
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many sign-in attempts. Please wait ${Math.ceil(rate.retryAfterSec / 60)} minutes before trying again.`,
      });
      return;
    }

    const profile = await repository.findProfileByEmail(email);
    const hashToCheck = profile?.password_hash || DUMMY_PASSWORD_HASH;
    const valid = await bcrypt.compare(password, hashToCheck);

    if (!profile || !profile.password_hash || !valid) {
      const errorMessage = !isSupabaseConfigured()
        ? 'Invalid email or password. Supabase is not connected yet — add EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Settings → Secrets to sign in with your Supabase account, or create a local preview account.'
        : 'Invalid email or password.';
      res.status(401).json({ error: errorMessage });
      return;
    }

    clearAuthRateLimit(rateKey);

    const role: UserRole =
      profile.role === 'admin' || profile.role === 'manager' ? profile.role : 'reader';
    const token = signSessionToken(profile.id, role);

    res.json({
      success: true,
      token,
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role,
        avatarUrl: profile.avatar_url || undefined,
        createdAt: profile.created_at,
      },
    });
  } catch (err) {
    console.error('POST /api/auth/login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

authRouter.post('/logout', requireAuth, (req, res) => {
  revokeSessionToken(extractBearerToken(req));
  res.json({ success: true });
});

authRouter.get('/profile', requireAuth, async (req, res) => {
  try {
    const profile = await repository.findProfileById(req.authUser!.id);
    if (!profile) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const role: UserRole =
      profile.role === 'admin' || profile.role === 'manager' ? profile.role : 'reader';
    const token = signSessionToken(profile.id, role);

    res.json({
      token,
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role,
        avatarUrl: profile.avatar_url || undefined,
        createdAt: profile.created_at,
      },
    });
  } catch (err) {
    console.error('GET /api/auth/profile error:', err);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
});

authRouter.put('/profile', requireAuth, async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const avatarUrl =
      req.body?.avatarUrl === null || req.body?.avatarUrl === undefined
        ? null
        : String(req.body.avatarUrl).trim();

    if (!fullName || fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Display name must be between 2 and 100 characters.' });
      return;
    }

    const updated = await repository.updateProfile(req.authUser!.id, {
      fullName,
      avatarUrl,
    });
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const token = signSessionToken(updated.id, updated.role);
    res.json({ success: true, token, user: updated });
  } catch (err) {
    console.error('PUT /api/auth/profile error:', err);
    res.status(500).json({ error: 'Could not update profile right now.' });
  }
});

authRouter.put('/password', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'All password fields are required.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'New password must be different from your current password.' });
      return;
    }

    const profile = await repository.findProfileById(req.authUser!.id);
    if (!profile || !profile.password_hash) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const matches = await bcrypt.compare(currentPassword, profile.password_hash);
    if (!matches) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await repository.updatePasswordHash(req.authUser!.id, newHash);

    // Revoke older sessions and issue a fresh token for this authenticated session
    revokeAllUserSessions(req.authUser!.id);
    const freshToken = signSessionToken(req.authUser!.id, req.authUser!.role);
    res.json({ success: true, token: freshToken });
  } catch (err) {
    console.error('PUT /api/auth/password error:', err);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

authRouter.delete('/account', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser!.id;
    revokeAllUserSessions(userId);
    revokeSessionToken(extractBearerToken(req));
    await repository.deleteAccount(userId);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/auth/account error:', err);
    res.status(500).json({ error: 'Could not delete account right now.' });
  }
});
