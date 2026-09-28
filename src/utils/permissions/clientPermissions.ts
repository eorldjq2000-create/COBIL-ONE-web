import type { AppUser, UserPermissions } from "@/contexts/AuthContext";
import { RankType, RankWeight } from "@/constants/rankWeight";
import { WRITE_PERMISSION_KEYS, type RankPermissionMatrix } from "./types";
import { isViewKey, resolveViewPermission, type ViewKey } from "./viewPermissions";

/**
 * 기존 permissionSettings.defaultWriteRankLevel (RankWeight 스케일, 10~100) 값을
 * 매트릭스로 즉석 변환하는 헬퍼 (lazy migration 용)
 * threshold: RankWeight 값 (예: 40 = 과장)
 */
export function buildMatrixFromThreshold(threshold: number): RankPermissionMatrix {
  const ranks: RankType[] = ["사원", "주임", "대리", "과장", "차장", "팀장", "부장", "지점장", "이사", "대표"];
  const moduleKeys: (keyof UserPermissions)[] = [
    'canWriteFinance', 'canWriteSales', 'canWriteProduction', 'canManageWarehouse', 'canApproveOrders'
  ];
  const matrix: RankPermissionMatrix = {};
  for (const rank of ranks) {
    matrix[rank] = {};
    const weight = RankWeight[rank];
    for (const key of moduleKeys) {
      (matrix[rank] as any)[key] = weight >= threshold;
    }
  }
  return matrix;
}

export const STRICT_OPT_IN_KEYS = new Set<string>([
  'canManageEmployeeId',
  'canViewAllPayroll',
  'canViewEvaluations'
]);

/**
 * 클라이언트 사이드 전역 권한 검사 유틸리티
 * 매트릭스 기반으로 재작성: custom_permissions 우선, 없으면 rankPermissionMatrix 룩업,
 * 그것도 없으면 기존 companyDefaultWriteRank(RankWeight 스케일)로 폴백
 *
 * @param user 현재 로그인된 유저 객체
 * @param permissionKey 검사할 상세 권한 키
 * @param rankMatrixOrDefaultRank 회사의 rankPermissionMatrix 또는 레거시 숫자 기본값
 * @returns 권한 보유 여부 (boolean)
 */
export function hasPermission(
  user: AppUser | null | undefined,
  permissionKey: keyof UserPermissions | ViewKey,
  rankMatrixOrDefaultRank?: RankPermissionMatrix | number | null
): boolean {
  if (!user) return false;

  // 1. 최고 관리자 및 인사 관리자는 모든 권한 프리패스
  if (user.role === 'master' || user.role === 'admin') return true;

  // ViewKey 판정 코어로 일원화
  if (isViewKey(permissionKey)) {
    const passedMatrix = (typeof rankMatrixOrDefaultRank === 'object' && rankMatrixOrDefaultRank !== null)
      ? rankMatrixOrDefaultRank
      : null;
    const matrix = passedMatrix ?? user.rankPermissionMatrix ?? null;
    return resolveViewPermission(user, matrix, permissionKey);
  }

  const permValue = user.custom_permissions?.[permissionKey as keyof UserPermissions];

  // 2. 민감/특수 관리 권한 검사: 최소 권한의 원칙 (Strict Opt-in, 기본값 false)
  if (STRICT_OPT_IN_KEYS.has(permissionKey as string)) {
    return permValue === true;
  }

  // 3. 쓰기 권한(Write) 검사: 최소 권한의 원칙 (Strict Opt-in)
  if (WRITE_PERMISSION_KEYS.has(permissionKey)) {
    // DB에 명시적으로 부여되거나 회수된 경우 우선 처리
    if (permValue === true) return true;
    if (permValue === false) return false;

    // 미지정(undefined) 상태 → 매트릭스 룩업
    const userRank = user.rank as RankType | undefined;

    // 3번째 인수가 숫자인 경우 (레거시 companyDefaultWriteRank): 그 값 이상이면 허용
    if (typeof rankMatrixOrDefaultRank === 'number') {
      const userWeight = userRank ? RankWeight[userRank] : 10;
      return userWeight >= rankMatrixOrDefaultRank;
    }

    // 3번째 인수가 매트릭스 객체인 경우
    const rankMatrix = rankMatrixOrDefaultRank;
    if (rankMatrix && userRank && rankMatrix[userRank]) {
      const matrixValue = (rankMatrix[userRank] as any)[permissionKey];
      if (typeof matrixValue === 'boolean') return matrixValue;
    }

    // 매트릭스도 없으면 false (안전한 기본값 — 명시적 허용이 없으면 차단)
    return false;
  }

  // 4. 읽기 권한(View) 및 알림 수신 검사: 하위 호환성 (Permissive Default Allow)
  return permValue !== false;
}

/**
 * 직원 상세권한 모달 등에서 체크박스 표시(checked) 상태를 판정하는 순수 함수.
 * clientPermissions.ts의 hasPermission() 판정(일반 직원 기준)과 동일한 결과를 반환한다.
 */
export function isPermissionChecked(
  customPermissions: Record<string, any> | null | undefined,
  permissionKey: string
): boolean {
  if (STRICT_OPT_IN_KEYS.has(permissionKey)) {
    return customPermissions?.[permissionKey] === true;
  }
  return customPermissions?.[permissionKey] !== false;
}

/**
 * custom_permissions 내 레거시 권한 키를 최신 키로 이관하는 순수 함수.
 * canViewHr (소문자 r) -> canViewHR (대문자 HR)
 */
export function migrateCustomPermissions(
  customPermissions: Record<string, any> | null | undefined
): Record<string, any> {
  if (!customPermissions || typeof customPermissions !== 'object') {
    return (customPermissions ?? {}) as Record<string, any>;
  }
  const result = { ...customPermissions } as any;
  if ('canViewHr' in result) {
    if (result.canViewHR === undefined) {
      result.canViewHR = result.canViewHr;
    }
    delete result.canViewHr;
  }
  return result;
}

/**
 * 지점 조회 범위 판정 (쓰기 권한 매트릭스와는 별개 축 — 이사 이상/master는 전사 조회, 그 외는 자기 지점만)
 */
export function isCompanyWideScope(rank?: RankType | null, role?: string | null): boolean {
  if (role === 'master' || role === 'admin') return true;
  if (!rank) return false;
  return (RankWeight[rank] ?? 0) >= RankWeight["이사"];
}

export function getViewableBranchSet(
  rank?: RankType | null,
  role?: string | null,
  myBranch?: string | null,
  allowedBranches?: string[] | null
): 'ALL' | Set<string> {
  if (isCompanyWideScope(rank, role)) return 'ALL';
  const set = new Set<string>();
  if (myBranch) set.add(myBranch);
  if (Array.isArray(allowedBranches)) allowedBranches.forEach(b => set.add(b));
  return set;
}
