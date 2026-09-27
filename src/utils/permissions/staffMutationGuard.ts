import { RankType, RankWeight } from "@/constants/rankWeight";

export type GuardResult = { ok: true } | { ok: false; status: 400 | 403; error: string };

const MASTER_ONLY_PERMISSIONS = [
  'canViewAllPayroll',
  'canRollbackWORM',
  'canManageBranches',
  'canManageSettings',
];

const DIRECTOR_ONLY_PERMISSIONS = [
  'canViewEvaluations',
  'canManageEmployeeId',
];

export function guardStaffMutation(input: {
  caller: { uid: string; role?: string; rank?: string; custom_permissions?: Record<string, unknown> };
  target: { uid: string; rank?: string; custom_permissions?: Record<string, unknown> };
  updates: Record<string, unknown>;
}): GuardResult {
  const { caller, target, updates } = input;

  // 5. 형식 검사 (master/admin 포함)
  if (updates.custom_permissions !== undefined) {
    const cp = updates.custom_permissions;
    if (
      typeof cp !== 'object' ||
      cp === null ||
      Array.isArray(cp) ||
      !Object.values(cp).every((v) => typeof v === 'boolean')
    ) {
      return { ok: false, status: 400, error: "권한 값 형식이 올바르지 않습니다." };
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

  // master 또는 admin은 1~4 규칙 건너뜀
  const isMaster = caller.role === 'master';
  const isAdmin = caller.role === 'admin';
  if (isMaster || isAdmin) {
    return { ok: true };
  }

  // 1. 본인 수정 금지
  if (target.uid === caller.uid) {
    const touchesProtected =
      updates.rank !== undefined ||
      updates.custom_permissions !== undefined ||
      updates.is_approved !== undefined;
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

  // 2. 대상 서열
  if (updates.rank !== undefined || updates.custom_permissions !== undefined) {
    if (targetWeight >= callerWeight) {
      return { ok: false, status: 403, error: "동급 또는 상급자의 직급·권한은 수정할 수 없습니다." };
    }
  }

  // 3. 새 직급
  if (updates.rank !== undefined) {
    const newRank = updates.rank as RankType;
    if (newRank !== targetRank) {
      const newRankWeight = RankWeight[newRank];
      if (newRankWeight >= callerWeight) {
        return { ok: false, status: 403, error: "본인 직급 이상으로 올릴 수 없습니다." };
      }
    }
  }

  // 4. 민감 권한
  if (updates.custom_permissions !== undefined) {
    const targetPerms = target.custom_permissions || {};
    const newPerms = updates.custom_permissions as Record<string, boolean>;

    for (const [key, val] of Object.entries(newPerms)) {
      if (val === true && targetPerms[key] !== true) {
        if (MASTER_ONLY_PERMISSIONS.includes(key)) {
          return { ok: false, status: 403, error: "이 권한은 대표(master)만 부여할 수 있습니다." };
        }
        if (DIRECTOR_ONLY_PERMISSIONS.includes(key)) {
          if (callerWeight < 90) {
            return { ok: false, status: 403, error: "이 권한은 이사 이상만 부여할 수 있습니다." };
          }
        }
      }
    }
  }

  return { ok: true };
}
