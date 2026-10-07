import { RankType, RankWeight } from "@/constants/rankWeight";
import type { RankPermissionMatrix } from "@/utils/permissions/types";
import {
  checkCallerHasPermRule,
  checkPromotionMatrixRule,
  checkUnblockedKeysRule,
  checkBranchPermissionsRule,
} from "./staffGuardRules";

export type GuardResult = { ok: true } | { ok: false; status: 400 | 403; error: string };

export function guardStaffMutation(input: {
  caller: { uid: string; role?: string; rank?: string; branch?: string | null; custom_permissions?: Record<string, unknown> };
  target: { uid: string; role?: string; rank?: string; custom_permissions?: Record<string, unknown>; is_approved?: boolean };
  updates: Record<string, unknown>;
  callerMatrix?: RankPermissionMatrix | null;
}): GuardResult {
  const { caller, target, updates, callerMatrix } = input;

  // 1. 형식 검사 (master/admin 포함 전원)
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

  // 2. 대상 role 보호 (비master는 대상이 master 또는 admin이면 어떤 변경이든 403)
  const isMaster = caller.role === 'master';
  const isAdmin = caller.role === 'admin';
  const targetRole = target.role;
  if (!isMaster && (targetRole === 'master' || targetRole === 'admin')) {
    return { ok: false, status: 403, error: "관리자 또는 대표 계정은 수정할 수 없습니다." };
  }

  // master 또는 admin은 형식 및 대상 role 검사 통과 시 나머지 통과
  if (isMaster || isAdmin) {
    return { ok: true };
  }

  // 3. 본인 수정 금지 (비master)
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

  // 4. 대상 서열 (비master)
  if (target.uid !== caller.uid && Object.keys(updates).length > 0) {
    if (targetWeight >= callerWeight) {
      return { ok: false, status: 403, error: "동급 또는 상급자의 직급·권한은 수정할 수 없습니다." };
    }
  }

  const checkCallerHasPerm = (key: string): GuardResult =>
    checkCallerHasPermRule(
      key,
      caller,
      callerWeight,
      (caller.custom_permissions || {}) as Record<string, unknown>,
      callerMatrix
    );

  // 5. 새 직급 및 승진 매트릭스 검사 (비master)
  if (updates.rank !== undefined) {
    const newRank = updates.rank as RankType;
    const newRankWeight = RankWeight[newRank];
    if (newRankWeight >= callerWeight) {
      return { ok: false, status: 403, error: "본인 직급 이상으로 올릴 수 없습니다." };
    }
    const promoRes = checkPromotionMatrixRule(newRank, callerMatrix, checkCallerHasPerm);
    if (!promoRes.ok) return promoRes;
  }

  // 6. 승인 상태 (비master)
  if (updates.is_approved !== undefined) {
    const targetApproved = target.is_approved !== false;
    const newApproved = Boolean(updates.is_approved);
    if (newApproved !== targetApproved && callerWeight < RankWeight['부장']) {
      return { ok: false, status: 403, error: "직원 승인 상태는 부장급 이상만 변경할 수 있습니다." };
    }
  }

  // 7. 권한 부여, 해제 및 지점 범위 (비master)
  if (updates.custom_permissions !== undefined) {
    const targetPerms = (target.custom_permissions || {}) as Record<string, unknown>;
    const callerPerms = (caller.custom_permissions || {}) as Record<string, unknown>;
    const newPerms = updates.custom_permissions as Record<string, unknown>;

    for (const [key, val] of Object.entries(newPerms)) {
      if (key === 'allowedBranches') continue;
      if (val === true && targetPerms[key] !== true) {
        const res = checkCallerHasPerm(key);
        if (!res.ok) return res;
      }
    }

    const unblockRes = checkUnblockedKeysRule(targetPerms, newPerms, checkCallerHasPerm);
    if (!unblockRes.ok) return unblockRes;

    if (Object.prototype.hasOwnProperty.call(newPerms, 'allowedBranches')) {
      const branchRes = checkBranchPermissionsRule(caller, callerPerms, targetPerms, newPerms);
      if (!branchRes.ok) return branchRes;
    }
  }

  return { ok: true };
}
