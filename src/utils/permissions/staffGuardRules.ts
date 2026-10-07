import { hasPermission } from "@/utils/permissions/clientPermissions";
import type { RankPermissionMatrix } from "@/utils/permissions/types";
import type { GuardResult } from "./staffMutationGuard";

export const MASTER_ONLY_PERMISSIONS = [
  'canViewAllPayroll',
  'canRollbackWORM',
  'canManageBranches',
  'canManageSettings',
  'canManagePermissions',
  'canViewAllBranches',
  'canViewAllBranchFinance',
  'canViewHR',
  'canWriteHR',
];

export const DIRECTOR_ONLY_PERMISSIONS = [
  'canViewEvaluations',
  'canManageEmployeeId',
];

export function checkCallerHasPermRule(
  key: string,
  caller: { role?: string; rank?: string; custom_permissions?: Record<string, unknown> },
  callerWeight: number,
  callerPerms: Record<string, unknown>,
  callerMatrix?: RankPermissionMatrix | null
): GuardResult {
  if (MASTER_ONLY_PERMISSIONS.includes(key)) {
    return { ok: false, status: 403, error: "이 권한은 대표(master)만 부여할 수 있습니다." };
  }
  if (DIRECTOR_ONLY_PERMISSIONS.includes(key)) {
    if (callerWeight < 90) {
      return { ok: false, status: 403, error: "이 권한은 이사 이상만 부여할 수 있습니다." };
    }
    return { ok: true };
  }
  const hasCallerPerm = key === 'canViewAllBranches'
    ? callerPerms[key] === true
    : hasPermission(
        { role: caller.role, rank: caller.rank, custom_permissions: caller.custom_permissions } as any,
        key as any,
        callerMatrix ?? null
      );
  if (!hasCallerPerm) {
    return { ok: false, status: 403, error: "본인에게 없는 권한은 부여할 수 없습니다." };
  }
  return { ok: true };
}

export function checkPromotionMatrixRule(
  newRank: string,
  callerMatrix: RankPermissionMatrix | null | undefined,
  checkCallerHasPerm: (key: string) => GuardResult
): GuardResult {
  if (!callerMatrix || typeof callerMatrix !== 'object') return { ok: true };
  const row = (callerMatrix as any)[newRank];
  if (!row || typeof row !== 'object') return { ok: true };
  for (const [key, val] of Object.entries(row)) {
    if (val === true) {
      const res = checkCallerHasPerm(key);
      if (!res.ok) return res;
    }
  }
  return { ok: true };
}

export function checkUnblockedKeysRule(
  targetPerms: Record<string, unknown>,
  newPerms: Record<string, unknown>,
  checkCallerHasPerm: (key: string) => GuardResult
): GuardResult {
  for (const [key, val] of Object.entries(targetPerms)) {
    if (key === 'allowedBranches') continue;
    if (val === false && (newPerms[key] === undefined || newPerms[key] === true)) {
      const res = checkCallerHasPerm(key);
      if (!res.ok) return res;
    }
  }
  return { ok: true };
}

export function checkBranchPermissionsRule(
  caller: { branch?: string | null },
  callerPerms: Record<string, unknown>,
  targetPerms: Record<string, unknown>,
  newPerms: Record<string, unknown>
): GuardResult {
  const targetBranches: string[] = Array.isArray(targetPerms.allowedBranches)
    ? (targetPerms.allowedBranches as string[])
    : [];
  const newBranches: string[] = Array.isArray(newPerms.allowedBranches)
    ? (newPerms.allowedBranches as string[])
    : [];

  const isDifferent =
    targetBranches.length !== newBranches.length ||
    targetBranches.some((b) => !newBranches.includes(b)) ||
    newBranches.some((b) => !targetBranches.includes(b));

  if (!isDifferent) return { ok: true };

  const hasCanViewAllBranches = callerPerms.canViewAllBranches === true;
  if (!hasCanViewAllBranches) {
    const callerBranches: string[] = Array.isArray(callerPerms.allowedBranches)
      ? [...(callerPerms.allowedBranches as string[])]
      : [];
    if (typeof caller.branch === 'string' && caller.branch && !callerBranches.includes(caller.branch)) {
      callerBranches.push(caller.branch);
    }
    const addedBranches = newBranches.filter((b) => !targetBranches.includes(b));
    if (!addedBranches.every((b) => callerBranches.includes(b))) {
      return { ok: false, status: 403, error: "본인에게 허용되지 않은 지점 권한은 부여할 수 없습니다." };
    }
  }
  return { ok: true };
}
