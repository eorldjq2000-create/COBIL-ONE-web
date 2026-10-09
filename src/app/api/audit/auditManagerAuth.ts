interface UserDataShape {
  role?: unknown;
  custom_permissions?: Record<string, unknown> | null;
}

/**
 * 감사 관리자 권한 판정 (서버 전용).
 * - master 또는 admin 역할이거나
 * - custom_permissions.canManageSettings === true 일 때만 허용
 */
export function isAuditManager(userData: unknown): boolean {
  if (!userData || typeof userData !== 'object' || Array.isArray(userData)) {
    return false;
  }

  const u = userData as UserDataShape;
  if (u.role === 'master' || u.role === 'admin') {
    return true;
  }

  if (
    u.custom_permissions &&
    typeof u.custom_permissions === 'object' &&
    !Array.isArray(u.custom_permissions) &&
    u.custom_permissions.canManageSettings === true
  ) {
    return true;
  }

  return false;
}
