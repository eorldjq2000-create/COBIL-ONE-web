import { hasPermission } from '@/utils/permissions';

export interface UserLike {
  uid?: string;
  role?: string;
  is_approved?: boolean;
  userData?: {
    role?: string;
    is_approved?: boolean;
    [key: string]: unknown;
  } | null;
  [key: string]: unknown;
}

function resolveUser(user: unknown): { role?: string; is_approved?: boolean } | null {
  if (!user || typeof user !== 'object') return null;
  const u = user as UserLike;
  const ud = u.userData && typeof u.userData === 'object' ? u.userData : u;
  return {
    role: ud.role,
    is_approved: ud.is_approved,
  };
}

/**
 * S: role === 'master' | 'admin' (설정) — 사장님·관리자만 등록·수정
 * is_approved === false 면 false
 * role === 'viewer' 면 false
 */
export function canEditEdiSettings(user: unknown): boolean {
  const info = resolveUser(user);
  if (!info) return false;
  if (info.is_approved === false) return false;
  if (info.role === 'viewer') return false;
  return info.role === 'master' || info.role === 'admin';
}

/**
 * V: canEditEdiSettings(user) 또는 canManageWarehouse / canWriteSales / canViewSales
 * is_approved === false 면 false
 * role === 'viewer' 면 false
 */
export function canViewEdi(user: unknown): boolean {
  if (canEditEdiSettings(user)) return true;
  const info = resolveUser(user);
  if (!info) return false;
  if (info.is_approved === false) return false;
  if (info.role === 'viewer') return false;

  return Boolean(
    hasPermission(user as any, 'canManageWarehouse') ||
    hasPermission(user as any, 'canWriteSales') ||
    hasPermission(user as any, 'canViewSales')
  );
}
