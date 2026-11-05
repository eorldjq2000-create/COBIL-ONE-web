import { hasStrictOptInServer } from "@/utils/permissions/serverPermissions";

interface UserDataPayload {
  role?: unknown;
  rank?: unknown;
  custom_permissions?: Record<string, unknown> | null;
  [key: string]: unknown;
}

/**
 * 4대보험 자격 상태 및 이벤트 쓰기 권한 검증
 * - master, admin, canWriteHR===true 허용
 * - canViewAllPayroll 단독 사용자(열람자) 및 canViewHR 단독 사용자는 거부(false)
 * - 문자열 'true'는 거부(false)
 */
export function canWriteFiling(userData: unknown): boolean {
  if (!userData || typeof userData !== 'object') {
    return false;
  }
  const user = userData as UserDataPayload;
  if (user.role === 'master' || user.role === 'admin') {
    return true;
  }
  if (hasStrictOptInServer(userData, 'canWriteHR')) {
    return true;
  }
  return false;
}

/**
 * 급여 파생 정보(보험료 장부, 연말정산 등) 열람 권한 검증
 * - master, admin, rank '대표', canViewAllPayroll===true 허용
 * - canViewHR 단독 사용자 및 문자열 'true'는 거부(false)
 */
export function canViewPayrollDerived(userData: unknown): boolean {
  if (!userData || typeof userData !== 'object') {
    return false;
  }

  const user = userData as UserDataPayload;

  if (user.role === 'master' || user.role === 'admin') {
    return true;
  }

  if (user.rank === '대표') {
    return true;
  }

  if (user.custom_permissions?.canViewAllPayroll === true) {
    return true;
  }

  return false;
}
