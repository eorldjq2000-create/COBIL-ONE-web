import type { UserPermissions } from "@/contexts/AuthContext";
import { RankType, RankWeight } from "@/constants/rankWeight";
import { resolveCompanyMatrix, STRICT_OPT_IN_KEYS } from "./clientPermissions";
import { isViewKey, resolveViewPermission, type ViewKey } from "./viewPermissions";
import {
  WRITE_PERMISSION_KEYS, type RankPermissionMatrix,
  type EffectivePermissionSource, type PermissionContext,
} from "./types";

export async function fetchPermissionContext(
  uid: string,
  company_code: string,
  adminDb: FirebaseFirestore.Firestore
): Promise<PermissionContext> {
  const userDoc = await adminDb.collection('Users').doc(uid).get();
  if (!userDoc.exists || userDoc.data()?.company_code !== company_code) {
    return { userData: null, deptAllowedModules: null, matrix: null, isLegacyFallback: false };
  }
  const userData = userDoc.data()!;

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

        deptAllowedModules = allowedUnion.size > 0 ? allowedUnion : null;
      }
    }
  }

  const companyDoc = await adminDb.collection('Companies').doc(company_code).get();
  let matrix: RankPermissionMatrix | null = null;
  let isLegacyFallback = false;

  if (companyDoc.exists) {
    const companyData = companyDoc.data()!;
    isLegacyFallback = !companyData.rankPermissionMatrix || typeof companyData.rankPermissionMatrix !== 'object';
    matrix = resolveCompanyMatrix(companyData);
  }

  return { userData, deptAllowedModules, matrix, isLegacyFallback };
}

export function evaluateEffectivePermission(
  context: PermissionContext,
  moduleKey: keyof UserPermissions | ViewKey
): { allowed: boolean; source: EffectivePermissionSource } {
  const { userData, deptAllowedModules, matrix, isLegacyFallback } = context;

  if (!userData) return { allowed: false, source: 'tenant_mismatch' };

  if (userData.role === 'master' || userData.role === 'admin') {
    return { allowed: true, source: 'master' };
  }

  if (isViewKey(moduleKey)) {
    const allowed = resolveViewPermission(userData, matrix, moduleKey);
    const hasCustom = typeof userData.custom_permissions?.[moduleKey] === 'boolean';
    return {
      allowed,
      source: hasCustom ? 'individual' : (isLegacyFallback ? 'legacy_threshold' : 'rank_matrix'),
    };
  }

  if (STRICT_OPT_IN_KEYS.has(moduleKey as string)) {
    const isAllowed = userData.custom_permissions?.[moduleKey] === true;
    return { allowed: isAllowed, source: 'individual' };
  }

  const customValue = userData.custom_permissions?.[moduleKey];
  if (customValue === true) return { allowed: true, source: 'individual' };
  if (customValue === false) return { allowed: false, source: 'individual' };

  if (WRITE_PERMISSION_KEYS.has(moduleKey) && deptAllowedModules !== null && deptAllowedModules.size > 0) {
    if (!deptAllowedModules.has(moduleKey as string)) {
      return { allowed: false, source: 'department_block' };
    }
  }

  const userRank = userData.rank as RankType | undefined;
  if (userRank && matrix && Object.prototype.hasOwnProperty.call(matrix, userRank)) {
    const row = matrix[userRank];
    if (row && typeof row === 'object') {
      const matrixValue = (row as any)[moduleKey];
      if (typeof matrixValue === 'boolean') {
        return { allowed: matrixValue, source: isLegacyFallback ? 'legacy_threshold' : 'rank_matrix' };
      }
    }
  }

  return { allowed: false, source: isLegacyFallback ? 'legacy_threshold' : 'rank_matrix' };
}

export async function getEffectivePermissionBreakdown(
  uid: string,
  company_code: string,
  moduleKey: keyof UserPermissions | ViewKey,
  adminDb: FirebaseFirestore.Firestore
): Promise<{ allowed: boolean; source: EffectivePermissionSource }> {
  const context = await fetchPermissionContext(uid, company_code, adminDb);
  return evaluateEffectivePermission(context, moduleKey);
}

export async function getEffectivePermissionBreakdownBatch(
  uid: string,
  company_code: string,
  moduleKeys: (keyof UserPermissions | ViewKey)[],
  adminDb: FirebaseFirestore.Firestore
): Promise<{ moduleKey: keyof UserPermissions | ViewKey; allowed: boolean; source: EffectivePermissionSource }[]> {
  const context = await fetchPermissionContext(uid, company_code, adminDb);
  return moduleKeys.map((moduleKey) => {
    const res = evaluateEffectivePermission(context, moduleKey);
    return { moduleKey, allowed: res.allowed, source: res.source };
  });
}

/**
 * 서버 API 라우트에서 실제 DB를 조회하여 쓰기 권한을 엄격하게 검증한다.
 * getEffectivePermissionBreakdown()에 위임하여 판정 결과만 리턴.
 */
export async function checkWritePermission(
  uid: string,
  company_code: string,
  moduleKey: keyof UserPermissions | ViewKey,
  adminDb: FirebaseFirestore.Firestore
): Promise<boolean> {
  const breakdown = await getEffectivePermissionBreakdown(uid, company_code, moduleKey, adminDb);
  return breakdown.allowed;
}

export async function checkViewPermission(
  uid: string,
  company_code: string,
  key: ViewKey,
  adminDb: FirebaseFirestore.Firestore,
  preloadedUserData?: any
): Promise<boolean> {
  if (preloadedUserData?.role === 'master' || preloadedUserData?.role === 'admin') return true;
  let context: PermissionContext;
  try {
    context = await fetchPermissionContext(uid, company_code, adminDb);
  } catch {
    return false;
  }
  return evaluateEffectivePermission(context, key).allowed;
}

export function canWriteHrServer(userData: any): boolean {
  if (!userData || typeof userData !== 'object') return false;
  return userData.role === 'master' || userData.role === 'admin' ||
    userData.custom_permissions?.canWriteHR === true ||
    userData.custom_permissions?.canViewAllPayroll === true;
}

export function canViewHrServer(userData: any): boolean {
  return canWriteHrServer(userData) || userData?.custom_permissions?.canViewHR === true;
}

// 2026-10-07 D-15: 보기 키(canViewHR)는 더 이상 관리 권한이 아니다
export function canManageHrServer(userData: any): boolean {
  return canWriteHrServer(userData);
}

/** 엄격 opt-in 권한 키 — custom_permissions 에 정확히 true 일 때만 허용(문자열 "true" 불가). OTP-PII 판정용. */
export function hasStrictOptInServer(userData: unknown, key: string): boolean {
  const perms = (userData as { custom_permissions?: Record<string, unknown> } | null | undefined)?.custom_permissions;
  return perms?.[key] === true;
}
