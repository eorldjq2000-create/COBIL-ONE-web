import type { AppUser } from "@/contexts/AuthContext";

/**
 * DB 규칙 canReadHrEvaluations(firestore.rules 304-309)와 동일하게 판정.
 * 관리자(admin)·직급 권한표는 DB 규칙에서 확인하지 않으므로 여기서도 확인하지 않는다.
 */
export function canReadHrEvaluations(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  return (
    user.role === 'master' ||
    user.rank === '이사' ||
    user.rank === '대표' ||
    user.custom_permissions?.canViewEvaluations === true
  );
}

/**
 * DB 규칙 canReadCandidates(firestore.rules 311-315)와 동일하게 판정.
 */
export function canReadCandidates(user: AppUser | null | undefined): boolean {
  if (!user) return false;
  return (
    canReadHrEvaluations(user) ||
    user.custom_permissions?.canViewHR === true
  );
}
