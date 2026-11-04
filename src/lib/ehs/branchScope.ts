import {
  isCompanyWide,
  allowedBranchUids,
  COMMON_BRANCH,
} from '@/lib/branch/branchScope';
import {
  scopeAdminQuery,
  filterByScope,
  applyBranchesParam,
} from '@/lib/branch/serverScope';
import type { AppUserData } from '@/lib/api-auth';

export function resolveEhsBranchScope(
  userData: AppUserData,
  branchesParam?: string | null
): 'ALL' | string[] {
  const branchUser = {
    role: userData.role,
    rank: userData.rank,
    branch_uid: userData.branch_code || userData.branch,
    custom_permissions: (userData as any).custom_permissions,
  };

  if (isCompanyWide(branchUser)) {
    return applyBranchesParam('ALL', branchesParam);
  }

  const allowed = allowedBranchUids(branchUser);
  if (!allowed.includes(COMMON_BRANCH)) {
    allowed.push(COMMON_BRANCH);
  }
  return applyBranchesParam(allowed, branchesParam);
}

export function scopeEhsQuery<T extends FirebaseFirestore.Query>(
  query: T,
  scope: 'ALL' | string[]
): T {
  return scopeAdminQuery(query, scope);
}

export function filterEhsByScope<T extends { branch_uid?: unknown }>(
  items: T[],
  scope: 'ALL' | string[]
): T[] {
  return filterByScope(items, scope);
}
