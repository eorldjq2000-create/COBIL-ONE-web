import { RankType, RankWeight } from "@/constants/rankWeight";
import { hasPermission } from "@/utils/permissions/clientPermissions";
import { VIEW_KEYS } from "@/utils/permissions/viewPermissions";
import { WRITE_PERMISSION_KEYS, type RankPermissionMatrix } from "@/utils/permissions/types";

export type GuardResult = { ok: true } | { ok: false; status: 400 | 403; error: string };

const MASTER_ONLY_PERMISSIONS = ['canViewAllPayroll', 'canRollbackWORM', 'canManageBranches', 'canManageSettings'];
const DIRECTOR_ONLY_PERMISSIONS = ['canViewEvaluations', 'canManageEmployeeId'];

export function guardStaffMutation(input: {
  caller: { uid: string; role?: string; rank?: string; branch?: string | null; custom_permissions?: Record<string, unknown> };
  target: { uid: string; rank?: string; custom_permissions?: Record<string, unknown>; is_approved?: boolean };
  updates: Record<string, unknown>;
  callerMatrix?: RankPermissionMatrix | null;
}): GuardResult {
  const { caller, target, updates, callerMatrix } = input;

  // 2. 형식 검사 (master/admin 포함 전원)
  if (updates.custom_permissions !== undefined) {
    const cp = updates.custom_permissions;
    if (typeof cp !== 'object' || cp === null || Array.isArray(cp)) {
      return { ok: false, status: 400, error: "권한 값 형식이 올바르지 않습니다." };
    }
    for (const [key, val] of Object.entries(cp as Record<string, unknown>)) {
      if (key === 'allowedBranches') {
        if (val === null) continue;
        if (
          !Array.isArray(val) ||
          val.length > 100 ||
          !val.every((item) => typeof item === 'string' && item.length >= 1 && item.length <= 50)
        ) {
          return { ok: false, status: 400, error: "권한 값 형식이 올바르지 않습니다." };
        }
      } else if (typeof val !== 'boolean') {
        return { ok: false, status: 400, error: "권한 값 형식이 올바르지 않습니다." };
      }
    }
  }

  if (updates.is_approved !== undefined && typeof updates.is_approved !== 'boolean') {
    return { ok: false, status: 400, error: "승인 상태 값 형식이 올바르지 않습니다." };
  }

  if (updates.rank !== undefined) {
    if (
      typeof updates.rank !== 'string' ||
      !Object.prototype.hasOwnProperty.call(RankWeight, updates.rank)
    ) {
      return { ok: false, status: 400, error: "알 수 없는 직급입니다." };
    }
  }

  // master 또는 admin은 2(형식)만 적용하고 나머지 통과
  const isMaster = caller.role === 'master';
  const isAdmin = caller.role === 'admin';
  if (isMaster || isAdmin) {
    return { ok: true };
  }

  // 1. 본인 수정 금지 (비master)
  if (target.uid === caller.uid) {
    const touchesProtected =
      updates.rank !== undefined ||
      updates.custom_permissions !== undefined ||
      updates.is_approved !== undefined ||
      updates.work_type !== undefined;
    if (touchesProtected) {
      return { ok: false, status: 403, error: "본인의 직급·권한·승인 상태는 수정할 수 없습니다." };
    }
  }

  const callerRank = (typeof caller.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, caller.rank))
    ? (caller.rank as RankType)
    : '사원';
  const callerWeight = RankWeight[callerRank];

  const targetRank = (typeof target.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, target.rank))
    ? (target.rank as RankType)
    : '사원';
  const targetWeight = RankWeight[targetRank];

  // 3. 대상 서열 (비master)
  if (target.uid !== caller.uid && Object.keys(updates).length > 0) {
    if (targetWeight >= callerWeight) {
      return { ok: false, status: 403, error: "동급 또는 상급자의 직급·권한은 수정할 수 없습니다." };
    }
  }

  // 4. 새 직급 (비master)
  if (updates.rank !== undefined) {
    const newRank = updates.rank as RankType;
    const newRankWeight = RankWeight[newRank];
    if (newRankWeight >= callerWeight) {
      return { ok: false, status: 403, error: "본인 직급 이상으로 올릴 수 없습니다." };
    }
  }

  // 5. 승인 상태 (비master)
  if (updates.is_approved !== undefined) {
    const targetApproved = target.is_approved !== false;
    const newApproved = Boolean(updates.is_approved);
    if (newApproved !== targetApproved) {
      if (callerWeight < RankWeight['부장']) {
        return { ok: false, status: 403, error: "직원 승인 상태는 부장급 이상만 변경할 수 있습니다." };
      }
    }
  }

  // 6 & 7. 권한 부여 및 지점 범위 (비master)
  if (updates.custom_permissions !== undefined) {
    const targetPerms = (target.custom_permissions || {}) as Record<string, unknown>;
    const callerPerms = (caller.custom_permissions || {}) as Record<string, unknown>;
    const newPerms = updates.custom_permissions as Record<string, unknown>;

    const checkCallerHasPerm = (key: string): GuardResult => {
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
    };

    for (const [key, val] of Object.entries(newPerms)) {
      if (key === 'allowedBranches') continue;
      if (val === true && targetPerms[key] !== true) {
        const res = checkCallerHasPerm(key);
        if (!res.ok) return res;
      }
    }

    const unblockedKeysToCheck = [...VIEW_KEYS, ...Array.from(WRITE_PERMISSION_KEYS)];
    for (const key of unblockedKeysToCheck) {
      if (targetPerms[key] === false && newPerms[key] === undefined) {
        const res = checkCallerHasPerm(key as string);
        if (!res.ok) return res;
      }
    }

    if (Object.prototype.hasOwnProperty.call(newPerms, 'allowedBranches')) {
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

      if (isDifferent) {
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
      }
    }
  }

  return { ok: true };
}
