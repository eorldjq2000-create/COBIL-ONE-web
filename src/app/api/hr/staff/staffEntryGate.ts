import { canManageHrServer, hasStrictOptInServer } from "@/utils/permissions/serverPermissions";

export const RESTRICTED_WORK_TYPES = ["퇴직자", "프리랜서", "알바"];

export interface StaffEntryGateParams {
  callerUserData: {
    role?: string;
    custom_permissions?: Record<string, unknown> | null;
    [key: string]: any;
  };
  updates: Record<string, unknown>;
  prevWorkType?: string | null;
}

export type StaffEntryGateResult =
  | { ok: true }
  | { ok: false; status: 403; error: string };

export function checkStaffEntryGate({
  callerUserData,
  updates,
  prevWorkType,
}: StaffEntryGateParams): StaffEntryGateResult {
  const isMaster = callerUserData.role === 'master';
  const isAdmin = callerUserData.role === 'admin';
  if (isMaster || isAdmin) {
    return { ok: true };
  }

  const hasCanManagePermissions = hasStrictOptInServer(callerUserData, 'canManagePermissions');
  const hasHrWrite = canManageHrServer(callerUserData);

  const newWorkType = updates.work_type !== undefined ? (updates.work_type as string) : undefined;
  const isTransitionToRestricted =
    newWorkType !== undefined &&
    RESTRICTED_WORK_TYPES.includes(newWorkType) &&
    newWorkType !== prevWorkType;

  const touchesRankOrPerms =
    updates.rank !== undefined ||
    updates.custom_permissions !== undefined ||
    isTransitionToRestricted;

  const touchesHrFields =
    updates.is_approved !== undefined ||
    updates.work_type !== undefined ||
    updates.employee_id !== undefined ||
    updates.join_date !== undefined;

  // 아무 권한도 없는 경우
  if (!hasCanManagePermissions && !hasHrWrite) {
    return { ok: false, status: 403, error: "HR 관리 권한이 없습니다." };
  }

  // 직급·권한 또는 근무형태 강등 요청에 권한 관리 키 필요
  if (touchesRankOrPerms && !hasCanManagePermissions) {
    return { ok: false, status: 403, error: "권한 관리 권한이 없습니다." };
  }

  // 인사 쓰기 필드 요청에 인사 쓰기 권한 필요
  if (touchesHrFields && !hasHrWrite) {
    return { ok: false, status: 403, error: "HR 관리 권한이 없습니다." };
  }

  return { ok: true };
}
