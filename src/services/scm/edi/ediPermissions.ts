import { checkWritePermission, checkViewPermission } from '@/utils/permissions/serverPermissions';
import type { ViewKey } from '@/utils/permissions/viewPermissions';

export interface EdiActorContext {
  uid?: string;
  company_code?: string;
  userData?: {
    company_code?: string;
    role?: string;
    is_approved?: boolean;
    [key: string]: unknown;
  } | null;
  role?: string;
  is_approved?: boolean;
  [key: string]: unknown;
}

function extractActor(actor: unknown): { uid: string; cc: string; userData: any } | null {
  if (!actor || typeof actor !== 'object') return null;
  const a = actor as any;
  const userData = a.userData || a;
  const uid = a.uid || userData.uid || '';
  const cc = a.company_code || userData.company_code || '';
  return { uid, cc, userData };
}

/**
 * S: master·admin (설정) — 동기
 * role === 'viewer' 는 항상 false
 */
export function canEdiSettings(userOrActor: unknown): boolean {
  if (!userOrActor || typeof userOrActor !== 'object') return false;
  const u = userOrActor as any;
  const userData = u.userData || u;
  if (userData.is_approved === false) return false;
  if (userData.role === 'viewer') return false;
  return userData.role === 'master' || userData.role === 'admin';
}

/**
 * W: master·admin 또는 canWriteSales (850 확정) — 비동기
 * role === 'viewer' 는 항상 false
 */
export async function canEdiConfirm(actor: unknown, db?: any): Promise<boolean> {
  const ctx = extractActor(actor);
  if (!ctx) return false;
  const { uid, cc, userData } = ctx;
  if (userData.is_approved === false) return false;
  if (userData.role === 'viewer') return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  if (!uid || !cc || !db) return false;

  try {
    return await checkWritePermission(uid, cc, 'canWriteSales', db);
  } catch {
    return false;
  }
}

/**
 * X: master·admin 또는 canManageWarehouse 또는 canWriteSales (856 생성·전송) — 비동기
 * role === 'viewer' 는 항상 false
 */
export async function canEdiShip(actor: unknown, db?: any): Promise<boolean> {
  const ctx = extractActor(actor);
  if (!ctx) return false;
  const { uid, cc, userData } = ctx;
  if (userData.is_approved === false) return false;
  if (userData.role === 'viewer') return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  if (!uid || !cc || !db) return false;

  try {
    const [canWh, canSales] = await Promise.all([
      checkWritePermission(uid, cc, 'canManageWarehouse', db),
      checkWritePermission(uid, cc, 'canWriteSales', db),
    ]);
    return canWh || canSales;
  } catch {
    return false;
  }
}

/**
 * V: S, W, X 중 하나 또는 canViewSales (조회) — 비동기
 * role === 'viewer' 는 항상 false
 */
export async function canEdiView(actor: unknown, db?: any): Promise<boolean> {
  const ctx = extractActor(actor);
  if (!ctx) return false;
  const { uid, cc, userData } = ctx;
  if (userData.is_approved === false) return false;
  if (userData.role === 'viewer') return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  if (!uid || !cc || !db) return false;

  try {
    const [canWh, canSales, canView] = await Promise.all([
      checkWritePermission(uid, cc, 'canManageWarehouse', db),
      checkWritePermission(uid, cc, 'canWriteSales', db),
      checkViewPermission(uid, cc, 'canViewSales' as ViewKey, db, userData),
    ]);
    return canWh || canSales || canView;
  } catch {
    return false;
  }
}
