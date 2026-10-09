import { isAuditManager } from '@/utils/permissions/auditManager';

interface UserDataShape {
  role?: unknown;
  custom_permissions?: Record<string, unknown> | null;
  canManageSettings?: unknown;
}

/**
 * 택배 계약 관리 권한 (설정 등록·수정·해지·승인 확인)
 * - auditManager의 isAuditManager 재사용 (master || admin || custom_permissions.canManageSettings === true)
 * - 최상위 userData.canManageSettings 만 true인 사용자는 제외 (403)
 */
export function canManageParcelContract(userData: unknown): boolean {
  return isAuditManager(userData);
}

/**
 * 택배 계약 목록 조회 권한
 * - 관리 권한자 (canManageParcelContract)
 * - 발행 권한자 (master || admin || custom_permissions.canManageWarehouse === true)
 * - viewer는 항상 false
 */
export function canViewParcelContracts(userData: unknown): boolean {
  if (!userData || typeof userData !== 'object' || Array.isArray(userData)) {
    return false;
  }

  const u = userData as UserDataShape;
  if (u.role === 'viewer') {
    return false;
  }

  if (canManageParcelContract(userData)) {
    return true;
  }

  if (u.role === 'master' || u.role === 'admin') {
    return true;
  }

  if (
    u.custom_permissions &&
    typeof u.custom_permissions === 'object' &&
    !Array.isArray(u.custom_permissions) &&
    u.custom_permissions.canManageWarehouse === true
  ) {
    return true;
  }

  return false;
}
