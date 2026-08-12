import { AppUser, UserPermissions } from "@/contexts/AuthContext";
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

/**
 * 서버 API 라우트에서 실제 DB를 조회하여 쓰기 권한을 엄격하게 검증한다.
 * 우선순위: master/admin 프리패스 → custom_permissions 명시적 값 → rankPermissionMatrix → 기존 threshold 폴백
 *
 * @param uid 검사할 사용자의 Firebase UID
 * @param company_code 대상 회사 코드 (테넌트 격리 검증에도 사용)
 * @param moduleKey 검사할 모듈 쓰기 권한 키
 * @param adminDb firebase-admin Firestore 인스턴스 (dynamic import를 피하기 위해 외부에서 주입)
 * @returns 권한 보유 여부 (boolean)
 */
export async function checkWritePermission(
  uid: string,
  company_code: string,
  moduleKey: keyof UserPermissions,
  adminDb: FirebaseFirestore.Firestore
): Promise<boolean> {
  const userDoc = await adminDb.collection('Users').doc(uid).get();
  if (!userDoc.exists) return false;

  const userData = userDoc.data()!;

  // 테넌트 격리: 해당 사용자가 요청 회사 소속인지 반드시 검증
  if (userData.company_code !== company_code) return false;

  // 1. master / admin 프리패스
  if (userData.role === 'master' || userData.role === 'admin') return true;

  // 2. custom_permissions 명시적 값 우선
  const customValue = userData.custom_permissions?.[moduleKey];
  if (customValue === true) return true;
  if (customValue === false) return false;

  // 2.5. 부서 범위(department scope) 체크 (custom_permissions 미지정 시)
  const userRank = userData.rank as RankType | undefined;
  const userRankWeight = userRank ? RankWeight[userRank] : 0;

  // 지점장(80) 이상은 부서 범위 체크를 우회 (이사+/master=전사, 지점장=자기지점 내에서 부서범위 우회)
  if (userRankWeight < RankWeight["지점장"]) {
    const deptIds: string[] = Array.isArray(userData.dept_ids) ? userData.dept_ids : [];
    if (deptIds.length > 0) {
      // 소속된 모든 부서의 allowed_modules 합집합 조회 (Firestore 'in' 쿼리 10개 제한 고려 안전 처리)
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

      if (!allowedUnion.has(moduleKey)) return false; // 소속 부서 중 어디에도 이 모듈이 허용되지 않으면 차단
    }
    // deptIds가 아예 없는 사용자(아직 어떤 부서에도 배정 안 됨)는 부서범위 제한을 적용하지 않고 그대로 매트릭스로 진행 (하위호환)
  }

  // 3. 회사 rankPermissionMatrix 조회
  const companyDoc = await adminDb.collection('Companies').doc(company_code).get();
  if (!companyDoc.exists) return false;
  const companyData = companyDoc.data()!;

  let matrix: RankPermissionMatrix | null = companyData.rankPermissionMatrix || null;

  // 4. Lazy migration: 매트릭스가 없으면 기존 threshold로 즉석 변환
  if (!matrix) {
    // defaultWriteRankLevel은 이미 RankWeight(10~100) 스케일로 저장되어 있을 수 있음
    // 과거 1~8 스케일로 저장된 경우: 4(과장) → RankWeight로 환산하면 40
    let threshold = companyData.permissionSettings?.defaultWriteRankLevel;
    if (!threshold) {
      threshold = 40; // 기본값: 과장(40) 이상 허용
    }
    // 만약 threshold가 8 이하(구 1~8 스케일)라면 RankWeight 스케일로 변환
    if (threshold <= 8) {
      const legacyToRankWeight: Record<number, number> = {
        1: 10, 2: 20, 3: 30, 4: 40, 5: 50, 6: 70, 7: 80, 8: 90
      };
      threshold = legacyToRankWeight[threshold] ?? 40;
    }
    matrix = buildMatrixFromThreshold(threshold);
  }

  // 5. 매트릭스에서 직급별 허용 여부 확인
  if (userRank && matrix[userRank]) {
    const matrixValue = (matrix[userRank] as any)[moduleKey];
    if (typeof matrixValue === 'boolean') return matrixValue;
  }

  return false;
}

/**
 * 지점 조회 범위 판정 (쓰기 권한 매트릭스와는 별개 축 — 이사 이상/master는 전사 조회, 그 외는 자기 지점만)
 */
export function isCompanyWideScope(rank: RankType | undefined, role: string | undefined): boolean {
  if (role === 'master' || role === 'admin') return true;
  if (!rank) return false;
  return RankWeight[rank] >= RankWeight["이사"];
}
