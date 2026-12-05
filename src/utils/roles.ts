import type { UserRole } from '../types/index.ts';

export function normalizeRole(role?: string | null): UserRole {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'admin') return 'admin';
  if (r === 'manager') return 'manager';
  return 'reader';
}

export function isAdmin(user?: { role?: string | null } | null): boolean {
  return normalizeRole(user?.role) === 'admin';
}

export function isManager(user?: { role?: string | null } | null): boolean {
  return normalizeRole(user?.role) === 'manager';
}

export function canManagePosts(user?: { role?: string | null } | null): boolean {
  const r = normalizeRole(user?.role);
  return r === 'admin' || r === 'manager';
}

export const ROLE_META: Record<UserRole, { label: string; description: string }> = {
  admin: {
    label: 'Admin',
    description: 'Full access · Manage users, roles, analytics, and all posts',
  },
  manager: {
    label: 'Manager',
    description: 'Editorial access · Create, edit, publish, and delete posts',
  },
  reader: {
    label: 'Reader',
    description: 'Standard access · Read, listen, bookmark, like, and purchase posts',
  },
};
