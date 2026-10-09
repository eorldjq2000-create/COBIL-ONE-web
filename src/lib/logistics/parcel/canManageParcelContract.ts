import { isAuditManager } from '@/utils/permissions/auditManager';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';

export interface ParcelContractActor {
  uid: string;
  company_code: string;
  userData: unknown;
}

interface UserDataShape {
  role?: unknown;
}

/**
 * 택배 계약 관리 권한 (설정 등록·수정·해지·승인 확인)
 * - auditManager의 isAuditManager 재사용
 * - 최상위 canManageSettings 만 true인 사용자는 제외 (403)
 */
export function canManageParcelContract(userData: unknown): boolean {
  return isAuditManager(userData);
}

/**
 * 택배 계약 목록 조회 권한
 * - 관리 권한자 또는 master/admin 또는 canManageWarehouse 쓰기 권한 보유자
 * - viewer는 항상 false
 */
export async function canViewParcelContracts(
  actor: ParcelContractActor,
  db: FirebaseFirestore.Firestore
): Promise<boolean> {
  const userData = actor?.userData;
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

  if (!actor?.uid || !actor?.company_code || !db) {
    return false;
  }

  try {
    return await checkWritePermission(
      actor.uid,
      actor.company_code,
      'canManageWarehouse',
      db
    );
  } catch {
    return false;
  }
}
