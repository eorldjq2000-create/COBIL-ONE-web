import { FieldValue, Firestore, DocumentSnapshot } from "firebase-admin/firestore";
import { logWORMEvent } from "@/lib/audit/wormLogger";
import { notifyMasterOfStaffChange } from "./staffChangeNotify";
import { RESTRICTED_WORK_TYPES } from "./staffEntryGate";
import { emitInsuranceEvent } from "@/services/hr/insurance/emitInsuranceEvent";
import {
  StaffUpdateError,
  resolveAllowedBranchUids,
  removeTargetFromDepartments,
  recordLegacyAuditTrail,
  logStaffFieldChanges,
} from "./staffUpdateExecutor.parts";

export { StaffUpdateError };

export interface ExecuteStaffUpdateParams {
  adminDb: Firestore;
  company_code: string;
  uid: string;
  callerRole?: string;
  callerUser?: any;
  caller?: any;
  targetUid: string;
  targetUserDoc: DocumentSnapshot;
  safeUpdates: Record<string, any>;
  updates: Record<string, any>;
  prevWorkType: any;
  isTransitioningToRestricted: boolean;
}

export async function executeStaffUpdate({
  adminDb,
  company_code,
  uid,
  callerRole,
  callerUser,
  caller,
  targetUid,
  targetUserDoc,
  safeUpdates,
  updates,
  prevWorkType,
  isTransitioningToRestricted,
}: ExecuteStaffUpdateParams) {
  const targetUserRef = targetUserDoc.ref;
  const batch = adminDb.batch();

  const prevData = targetUserDoc.data() || {};
  const prevRank = prevData.rank ?? '사원';
  const prevApproved = prevData.is_approved ?? false;
  const prevCustomPerms = prevData.custom_permissions ?? null;
  const prevJoinDate = prevData.join_date ?? null;

  const changesBefore: any = {
    rank: prevRank,
    work_type: prevWorkType,
    dept_ids: prevData.dept_ids,
    custom_permissions: prevCustomPerms,
    join_date: prevJoinDate,
  };

  // BR-C2: custom_permissions.allowedBranches 가 오면 지점 마스터로 uid 배열 검증
  const targetAllowedBranches =
    safeUpdates.custom_permissions?.allowedBranches !== undefined
      ? safeUpdates.custom_permissions.allowedBranches
      : updates?.custom_permissions?.allowedBranches;

  if (targetAllowedBranches !== undefined) {
    const uids = await resolveAllowedBranchUids(adminDb, company_code, targetAllowedBranches);
    safeUpdates.allowed_branch_uids = uids;
  }

  if (isTransitioningToRestricted) {
    safeUpdates.rank = '사원';
    safeUpdates.permission_level = 1;
    safeUpdates.dept_ids = [];
    safeUpdates.custom_permissions = FieldValue.delete();
    safeUpdates.allowed_branch_uids = [];

    const prevDeptIds: string[] = Array.isArray(prevData.dept_ids) ? prevData.dept_ids : [];
    await removeTargetFromDepartments(adminDb, company_code, targetUid, prevDeptIds, batch);
  }

  batch.update(targetUserRef, safeUpdates);
  await batch.commit();

  const updatedTargetDoc = await targetUserRef.get();
  const nextData = updatedTargetDoc.data() || {};
  const newRank = nextData.rank ?? '사원';
  const newApproved = nextData.is_approved ?? false;
  const newWorkType = nextData.work_type ?? null;
  const newCustomPerms = nextData.custom_permissions ?? null;
  const newJoinDate = nextData.join_date ?? null;
  const targetName = nextData.user_name || nextData.name || prevData.user_name || prevData.name || targetUid;

  const rankChanged = safeUpdates.rank !== undefined && prevRank !== newRank;
  const approvedChanged = safeUpdates.is_approved !== undefined && prevApproved !== newApproved;
  const workTypeChanged = safeUpdates.work_type !== undefined && prevWorkType !== newWorkType;
  const customPermsChanged =
    safeUpdates.custom_permissions !== undefined &&
    JSON.stringify(prevCustomPerms ?? {}) !== JSON.stringify(newCustomPerms ?? {});

  // 1. WORM 감사 로그 기록
  if (isTransitioningToRestricted) {
    try {
      await logWORMEvent({
        company_code, operator_uid: uid, actionType: 'UPDATE', targetModule: 'Users',
        targetId: targetUid, changesBefore,
        changesAfter: {
          rank: newRank, work_type: newWorkType, dept_ids: nextData.dept_ids,
          custom_permissions: newCustomPerms, join_date: newJoinDate,
        },
      });
    } catch (e) {
      console.error('[WORM] Transition to restricted log failed:', e);
    }
    await emitInsuranceEvent(adminDb, {
      type: 'LOSE', cc: company_code, uid: targetUid, name: targetName, source: 'WORK_TYPE', actor: callerUser || caller,
    }).catch(() => {});
  } else {
    await logStaffFieldChanges({
      company_code, uid, targetUid, rankChanged, prevRank, newRank,
      approvedChanged, prevApproved, newApproved, customPermsChanged, prevCustomPerms, newCustomPerms,
    });

    if (approvedChanged && newApproved === true) {
      await Promise.resolve(emitInsuranceEvent(adminDb, {
        type: 'ACQUIRE', cc: company_code, uid: targetUid, name: targetName,
        date: nextData.join_date, workType: nextData.work_type, source: 'APPROVE_STAFF', actor: callerUser || caller,
      })).catch(() => {});
    }

    if (workTypeChanged) {
      try {
        await logWORMEvent({
          company_code, operator_uid: uid, actionType: 'UPDATE', targetModule: 'Users.work_type',
          targetId: targetUid, reason: '직원 근무형태 변경',
          changesBefore: { work_type: prevWorkType }, changesAfter: { work_type: newWorkType },
        });
      } catch (e) { console.error('[WORM] Work type update log failed:', e); }

      if (newWorkType === '퇴직자' || RESTRICTED_WORK_TYPES.includes(newWorkType)) {
        await Promise.resolve(emitInsuranceEvent(adminDb, {
          type: 'LOSE', cc: company_code, uid: targetUid, name: targetName, source: 'WORK_TYPE', actor: callerUser || caller,
        })).catch(() => {});
      } else if (RESTRICTED_WORK_TYPES.includes(prevWorkType) && !RESTRICTED_WORK_TYPES.includes(newWorkType)) {
        await Promise.resolve(emitInsuranceEvent(adminDb, {
          type: 'ACQUIRE', cc: company_code, uid: targetUid, name: targetName,
          date: newJoinDate || prevJoinDate, source: 'WORK_TYPE', workType: newWorkType, actor: callerUser || caller,
        })).catch(() => {});
      }
    }
  }

  if (safeUpdates.join_date !== undefined && prevJoinDate !== newJoinDate) {
    try {
      await logWORMEvent({
        company_code, operator_uid: uid, actionType: 'UPDATE', targetModule: 'Users.join_date',
        targetId: targetUid, reason: '직원 입사일 변경',
        changesBefore: { join_date: prevJoinDate }, changesAfter: { join_date: newJoinDate },
      });
    } catch (e) { console.error('[WORM] Join date update log failed:', e); }

    if (!RESTRICTED_WORK_TYPES.includes(newWorkType)) {
      await Promise.resolve(emitInsuranceEvent(adminDb, {
        type: 'ACQUIRE', cc: company_code, uid: targetUid, name: targetName,
        date: newJoinDate, source: 'WORK_TYPE', workType: newWorkType, actor: callerUser || caller,
      })).catch(() => {});
    }
  }

  // 2. 대표 알림 (실제 변경 발생 시)
  const changedItems: string[] = [];
  if (rankChanged) changedItems.push('직급');
  if (customPermsChanged) changedItems.push('권한');
  if (approvedChanged) changedItems.push('승인 상태');
  if (workTypeChanged) changedItems.push('근무형태');

  if (changedItems.length > 0) {
    await notifyMasterOfStaffChange({
      adminDb, company_code, callerUid: uid, callerRole, targetUid, targetName, changedItems,
    });
  }

  // 3. 레거시 감사 로그 (Audit Trail)
  await recordLegacyAuditTrail({
    adminDb, company_code, uid, callerUser, caller, targetUid, safeUpdates,
  });
}
