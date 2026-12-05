import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../../src/types/index.ts';

export type Permission =
  | 'posts:read'
  | 'posts:view_private'
  | 'posts:create'
  | 'posts:update'
  | 'posts:delete'
  | 'posts:like'
  | 'posts:purchase'
  | 'ai:generate'
  | 'users:read'
  | 'users:manage'
  | 'analytics:read';

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  admin: new Set<Permission>([
    'posts:read',
    'posts:view_private',
    'posts:create',
    'posts:update',
    'posts:delete',
    'posts:like',
    'posts:purchase',
    'ai:generate',
    'users:read',
    'users:manage',
    'analytics:read',
  ]),
  manager: new Set<Permission>([
    'posts:read',
    'posts:view_private',
    'posts:create',
    'posts:update',
    'posts:delete',
    'posts:like',
    'posts:purchase',
    'ai:generate',
  ]),
  reader: new Set<Permission>([
    'posts:read',
    'posts:like',
    'posts:purchase',
  ]),
};

export function hasPermission(role: UserRole | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.authUser.role, permission)) {
      res.status(403).json({
        error: 'Insufficient permissions for this action.',
      });
      return;
    }
    next();
  };
}
