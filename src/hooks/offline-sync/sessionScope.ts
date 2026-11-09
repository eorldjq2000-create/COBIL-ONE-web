import type { PendingAction } from "./types";
import { isHqBranch } from "@/lib/branch/isHqBranch";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(id?: string | null): boolean {
  if (!id || typeof id !== "string") return false;
  return UUID_REGEX.test(id.trim());
}

export function normalizeUuid(id?: string | null): string | null {
  if (!id || typeof id !== "string") return null;
  const trimmed = id.trim().toLowerCase();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * 지점 파라미터 정제.
 * HQ, ALL은 프론트엔드 전체 보기 선택값이므로 HTTP 헤더/쿼리 UUID 자리에서 제외(null).
 * 유효한 UUID만 쉼표로 연결하여 반환하며, 빈 값/중복/%2C 등을 필터링한다.
 */
export function sanitizeBranchParam(branchParam?: string | string[] | null): string | null {
  if (!branchParam) return null;

  let rawList: string[] = [];
  if (Array.isArray(branchParam)) {
    rawList = branchParam;
  } else if (typeof branchParam === "string") {
    // %2C 및 쉼표 분리
    const decoded = branchParam.replace(/%2C/gi, ",");
    rawList = decoded.split(",");
  }

  const validUuids = new Set<string>();
  for (const raw of rawList) {
    const val = raw.trim();
    if (!val) continue;
    const upper = val.toUpperCase();
    if (isHqBranch(val) || upper === "ALL") continue;
    const normalized = normalizeUuid(val);
    if (normalized) {
      validUuids.add(normalized);
    }
  }

  if (validUuids.size === 0) return null;
  return Array.from(validUuids).join(",");
}

export interface SessionScope {
  authUserId: string | null;
  companyId: string | null;
  branchId?: string | null;
}

/**
 * 작업 항목이 현재 로그인 사용자와 선택된 회사의 스코프에 속하는지 검증한다.
 */
export function isActionInScope(
  action: PendingAction,
  currentScope: { authUserId: string | null; companyId: string | null }
): boolean {
  if (!currentScope.authUserId || !currentScope.companyId) return false;

  const userMatch =
    normalizeUuid(action.authUserId) === normalizeUuid(currentScope.authUserId);
  const companyMatch =
    normalizeUuid(action.companyId) === normalizeUuid(currentScope.companyId);

  return Boolean(userMatch && companyMatch);
}

/**
 * 과거 company_code만 있거나 UUID 형식이 아닌 미검증 항목 여부 판정.
 * 신뢰할 수 있는 authUserId/companyId가 없으면 네트워크 전송을 차단하고 수동 검토로 격리한다.
 */
export function isLegacyOrUnverifiedAction(action: PendingAction): boolean {
  const hasValidUser = isValidUuid(action.authUserId);
  const hasValidCompany = isValidUuid(action.companyId);

  // companyId나 authUserId가 유효한 UUID가 아니면 레거시/미검증 항목
  return !hasValidUser || !hasValidCompany;
}
