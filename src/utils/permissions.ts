import type { AppUser, UserPermissions } from "@/contexts/AuthContext";
import { RankType, RankWeight } from "@/constants/rankWeight";

// 향후 쓰기 권한이 추가될 때마다 이곳 배열에만 추가하면 시스템 전반에 일괄 적용됨 (단일 진실 출처)
export const WRITE_PERMISSION_KEYS = new Set<keyof UserPermissions>([
  'canWriteFinance',
  'canWriteSales',
  'canWriteProduction',
  'canManageWarehouse',
  'canApproveOrders'
]);

// 직급별 매트릭스 타입 정의
export type RankPermissionMatrix = {
  [rank in RankType]?: {
    [moduleKey in keyof UserPermissions]?: boolean;
  };
};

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
  permissionKey: keyof UserPermissions,
  rankMatrixOrDefaultRank?: RankPermissionMatrix | number | null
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

  // 3. 읽기 권한(View) 및 알림 수신 검사: 하위 호환성 (Permissive Default Allow)
  return permValue !== false;
}

// ─────────────────────────────────────────────────────────────────────────────
// 서버 사이드 전용 함수 (firebase-admin 사용)
// ─────────────────────────────────────────────────────────────────────────────

export type EffectivePermissionSource = 
  | 'individual' 
  | 'department_block' 
  | 'rank_matrix' 
  | 'legacy_threshold' 
  | 'master' 
  | 'tenant_mismatch';

export interface PermissionContext {
  userData: FirebaseFirestore.DocumentData | null;
  deptAllowedModules: Set<string> | null;
  matrix: RankPermissionMatrix | null;
  isLegacyFallback: boolean;
}

export async function fetchPermissionContext(
  uid: string,
  company_code: string,
  adminDb: FirebaseFirestore.Firestore
): Promise<PermissionContext> {
  const userDoc = await adminDb.collection('Users').doc(uid).get();
  if (!userDoc.exists) {
    return { userData: null, deptAllowedModules: null, matrix: null, isLegacyFallback: false };
  }

  const userData = userDoc.data()!;
  if (userData.company_code !== company_code) {
    return { userData: null, deptAllowedModules: null, matrix: null, isLegacyFallback: false };
  }

  let deptAllowedModules: Set<string> | null = null;

  // master/admin은 부서 및 매트릭스 조회가 필요 없음
  if (userData.role !== 'master' && userData.role !== 'admin') {
    const userRank = userData.rank as RankType | undefined;
    const userRankWeight = userRank ? RankWeight[userRank] : 0;

    if (userRankWeight < RankWeight["지점장"]) {
      const deptIds: string[] = Array.isArray(userData.dept_ids) ? userData.dept_ids : [];
      if (deptIds.length > 0) {
        const allowedUnion = new Set<string>();
        const chunkSize = 10;
        const deptIdChunks: string[][] = [];
        for (let i = 0; i < deptIds.length; i += chunkSize) {
          deptIdChunks.push(deptIds.slice(i, i + chunkSize));
        }

        const chunkSnapshots = await Promise.all(
          deptIdChunks.map(chunk =>
            adminDb.collection('Companies').doc(company_code)
              .collection('Departments').where('__name__', 'in', chunk).get()
          )
        );

        chunkSnapshots.forEach(snap => {
          snap.forEach(d => {
            (d.data().allowed_modules || []).forEach((m: string) => allowedUnion.add(m));
          });
        });

        deptAllowedModules = allowedUnion;
      }
    }
  }

  const companyDoc = await adminDb.collection('Companies').doc(company_code).get();
  let matrix: RankPermissionMatrix | null = null;
  let isLegacyFallback = false;

  if (companyDoc.exists) {
    const companyData = companyDoc.data()!;
    matrix = companyData.rankPermissionMatrix || null;
    if (!matrix) {
      isLegacyFallback = true;
      let threshold = companyData.permissionSettings?.defaultWriteRankLevel;
      if (!threshold) {
        threshold = 40;
      }
      if (threshold <= 8) {
        const legacyToRankWeight: Record<number, number> = {
          1: 10, 2: 20, 3: 30, 4: 40, 5: 50, 6: 70, 7: 80, 8: 90
        };
        threshold = legacyToRankWeight[threshold] ?? 40;
      }
      matrix = buildMatrixFromThreshold(threshold);
    }
  }

  return { userData, deptAllowedModules, matrix, isLegacyFallback };
}

export function evaluateEffectivePermission(
  context: PermissionContext,
  moduleKey: keyof UserPermissions
): { allowed: boolean; source: EffectivePermissionSource } {
  const { userData, deptAllowedModules, matrix, isLegacyFallback } = context;

  if (!userData) return { allowed: false, source: 'tenant_mismatch' };

  if (userData.role === 'master' || userData.role === 'admin') {
    return { allowed: true, source: 'master' };
  }

  const customValue = userData.custom_permissions?.[moduleKey];
  if (customValue === true) return { allowed: true, source: 'individual' };
  if (customValue === false) return { allowed: false, source: 'individual' };

  if (deptAllowedModules !== null) {
    if (!deptAllowedModules.has(moduleKey as string)) {
      return { allowed: false, source: 'department_block' };
    }
  }

  const userRank = userData.rank as RankType | undefined;
  if (userRank && matrix && matrix[userRank]) {
    const matrixValue = (matrix[userRank] as any)[moduleKey];
    if (typeof matrixValue === 'boolean') {
      return { allowed: matrixValue, source: isLegacyFallback ? 'legacy_threshold' : 'rank_matrix' };
    }
  }

  return { allowed: false, source: isLegacyFallback ? 'legacy_threshold' : 'rank_matrix' };
}

export async function getEffectivePermissionBreakdown(
  uid: string,
  company_code: string,
  moduleKey: keyof UserPermissions,
  adminDb: FirebaseFirestore.Firestore
): Promise<{ allowed: boolean; source: EffectivePermissionSource }> {
  const context = await fetchPermissionContext(uid, company_code, adminDb);
  return evaluateEffectivePermission(context, moduleKey);
}

export async function getEffectivePermissionBreakdownBatch(
  uid: string,
  company_code: string,
  moduleKeys: (keyof UserPermissions)[],
  adminDb: FirebaseFirestore.Firestore
): Promise<{ moduleKey: keyof UserPermissions; allowed: boolean; source: EffectivePermissionSource }[]> {
  const context = await fetchPermissionContext(uid, company_code, adminDb);
  return moduleKeys.map((moduleKey) => {
    const res = evaluateEffectivePermission(context, moduleKey);
    return {
      moduleKey,
      allowed: res.allowed,
      source: res.source,
    };
  });
}

/**
 * 서버 API 라우트에서 실제 DB를 조회하여 쓰기 권한을 엄격하게 검증한다.
 * getEffectivePermissionBreakdown()에 위임하여 판정 결과만 리턴.
 */
export async function checkWritePermission(
  uid: string,
  company_code: string,
  moduleKey: keyof UserPermissions,
  adminDb: FirebaseFirestore.Firestore
): Promise<boolean> {
  const breakdown = await getEffectivePermissionBreakdown(uid, company_code, moduleKey, adminDb);
  return breakdown.allowed;
}

/**
 * 지점 조회 범위 판정 (쓰기 권한 매트릭스와는 별개 축 — 이사 이상/master는 전사 조회, 그 외는 자기 지점만)
 */
export function isCompanyWideScope(rank: RankType | undefined, role: string | undefined): boolean {
  if (role === 'master' || role === 'admin') return true;
  if (!rank) return false;
  return RankWeight[rank] >= RankWeight["이사"];
}

export function getViewableBranchSet(
  rank: RankType | undefined,
  role: string | undefined,
  myBranch: string | undefined,
  allowedBranches?: string[] | null
): 'ALL' | Set<string> {
  if (isCompanyWideScope(rank, role)) return 'ALL';
  const set = new Set<string>();
  if (myBranch) set.add(myBranch);
  if (Array.isArray(allowedBranches)) allowedBranches.forEach(b => set.add(b));
  return set;
}

