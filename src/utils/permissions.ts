import { AppUser, UserPermissions } from "@/contexts/AuthContext";

// 향후 쓰기 권한이 추가될 때마다 이곳 배열에만 추가하면 시스템 전반에 일괄 적용됨 (단일 진실 출처)
export const WRITE_PERMISSION_KEYS = new Set<keyof UserPermissions>([
  'canWriteFinance',
  'canWriteSales',
  'canWriteProduction',
  'canManageWarehouse',
  'canApproveOrders'
]);

/**
 * 전역 권한 검사 유틸리티
 * 
 * @param user 현재 로그인된 유저 객체
 * @param permissionKey 검사할 상세 권한 키
 * @param companyDefaultWriteRank 회사별로 지정된 쓰기 권한 기본 부여 최하한 직급 (기본값: 4=과장)
 * @returns 권한 보유 여부 (boolean)
 */
export function hasPermission(
  user: AppUser | null | undefined,
  permissionKey: keyof UserPermissions,
  companyDefaultWriteRank: number = 4
): boolean {
  if (!user) return false;
  
  // 1. 최고 관리자 및 인사 관리자는 모든 권한 프리패스
  if (user.role === 'master' || user.role === 'admin') return true;

  const permValue = user.custom_permissions?.[permissionKey];

  // 2. 쓰기 권한(Write) 검사: 최소 권한의 원칙 (Strict Opt-in)
  if (WRITE_PERMISSION_KEYS.has(permissionKey)) {
    // DB에 명시적으로 부여되거나 회수된 경우 우선 처리
    if (permValue === true) return true;
    if (permValue === false) return false;
    
    // 미지정(undefined) 상태일 경우 회사 커스텀 정책(Role-based Default)에 따라 부여
    const rankLevel = user.permission_level || 1;
    return rankLevel >= companyDefaultWriteRank;
  }

  // 3. 읽기 권한(View) 및 알림 수신 검사: 하위 호환성 (Permissive Default Allow)
  return permValue !== false;
}
