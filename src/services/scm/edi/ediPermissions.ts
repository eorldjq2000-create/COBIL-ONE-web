export interface EdiUserData {
  role?: string;
  is_approved?: boolean;
  custom_permissions?: {
    canWriteSales?: boolean;
    canViewSales?: boolean;
    canManageWarehouse?: boolean;
    [key: string]: unknown;
  } | null;
  [key: string]: unknown;
}

function hasFlag(user: EdiUserData, key: 'canWriteSales' | 'canViewSales' | 'canManageWarehouse'): boolean {
  if (user.custom_permissions && user.custom_permissions[key] === true) {
    return true;
  }
  if (user[key] === true) {
    return true;
  }
  return false;
}

/**
 * S: master·admin (설정)
 * role === 'viewer' 는 항상 false
 */
export function canEdiSettings(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false;
  const u = user as EdiUserData;
  if (u.role === 'viewer') return false;
  if (u.is_approved === false) return false;
  return u.role === 'master' || u.role === 'admin';
}

/**
 * W: master·admin 또는 canWriteSales (850 확정)
 * role === 'viewer' 는 항상 false
 */
export function canEdiConfirm(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false;
  const u = user as EdiUserData;
  if (u.role === 'viewer') return false;
  if (u.is_approved === false) return false;
  if (canEdiSettings(u)) return true;
  return hasFlag(u, 'canWriteSales');
}

/**
 * X: master·admin 또는 canManageWarehouse 또는 canWriteSales (856 생성·전송)
 * role === 'viewer' 는 항상 false
 */
export function canEdiShip(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false;
  const u = user as EdiUserData;
  if (u.role === 'viewer') return false;
  if (u.is_approved === false) return false;
  if (canEdiSettings(u)) return true;
  return hasFlag(u, 'canManageWarehouse') || hasFlag(u, 'canWriteSales');
}

/**
 * V: S, W, X 중 하나 또는 canViewSales (조회)
 * role === 'viewer' 는 항상 false
 */
export function canEdiView(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false;
  const u = user as EdiUserData;
  if (u.role === 'viewer') return false;
  if (u.is_approved === false) return false;
  if (canEdiSettings(u) || canEdiConfirm(u) || canEdiShip(u)) return true;
  return hasFlag(u, 'canViewSales');
}
