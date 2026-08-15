import type { UserPermissions } from "@/contexts/AuthContext";
import { RankType, RankWeight } from "@/constants/rankWeight";
import { buildMatrixFromThreshold } from "./clientPermissions";
import type {
  RankPermissionMatrix,
  EffectivePermissionSource,
  PermissionContext
} from "./types";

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
