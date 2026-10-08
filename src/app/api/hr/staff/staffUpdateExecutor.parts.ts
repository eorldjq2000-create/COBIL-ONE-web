import { Firestore, WriteBatch, FieldValue } from "firebase-admin/firestore";
import { resolveBranchRef } from "@/lib/branch/branchMaster";
import { actorBranchUid } from "@/lib/branch/docBranch";
import { logWORMEvent } from "@/lib/audit/wormLogger";

export class StaffUpdateError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'StaffUpdateError';
    this.status = status;
  }
}

export async function resolveAllowedBranchUids(
  adminDb: Firestore,
  company_code: string,
  allowedBranches: unknown
): Promise<string[]> {
  if (allowedBranches === null) return [];
  if (!Array.isArray(allowedBranches)) {
    throw new StaffUpdateError('허용 지점 목록 형식이 올바르지 않습니다.', 400);
  }
  if (allowedBranches.length === 0) return [];
  if (allowedBranches.length > 28) {
    throw new StaffUpdateError('허용 지점은 최대 28개까지 지정할 수 있습니다.', 400);
  }

  const uids: string[] = [];
  for (const rawName of allowedBranches) {
    if (typeof rawName !== 'string' || !rawName.trim()) {
      throw new StaffUpdateError('존재하지 않는 지점입니다.', 400);
    }
    const ref = await resolveBranchRef(adminDb, company_code, { branch_name: rawName });
    if (!ref) {
      throw new StaffUpdateError('존재하지 않는 지점입니다.', 400);
    }
    // 본사 별칭 제외 (본사는 항상 허용이라 uid null)
    if (ref.uid === null) continue;
    uids.push(ref.uid);
  }

  const uniqueUids = Array.from(new Set(uids));
  if (uniqueUids.length > 28) {
    throw new StaffUpdateError('허용 지점은 최대 28개까지 지정할 수 있습니다.', 400);
  }
  return uniqueUids;
}

export async function removeTargetFromDepartments(
  adminDb: Firestore,
  company_code: string,
  targetUid: string,
  prevDeptIds: string[],
  batch: WriteBatch
): Promise<void> {
  if (!Array.isArray(prevDeptIds) || prevDeptIds.length === 0) return;
  const chunkSize = 10;
  for (let i = 0; i < prevDeptIds.length; i += chunkSize) {
    const chunk = prevDeptIds.slice(i, i + chunkSize);
    const deptDocs = await adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Departments")
      .where("__name__", "in", chunk)
      .get();

    deptDocs.forEach((dDoc) => {
      const dData = dDoc.data();
      const memberUids: string[] = dData.member_uids || [];
      const updatedMembers = memberUids.filter((u) => u !== targetUid);
      const deptUpdate: any = { member_uids: updatedMembers };
      if (dData.head_uid === targetUid) {
        deptUpdate.head_uid = null;
      }
      batch.update(dDoc.ref, deptUpdate);
    });
  }
}

export async function recordLegacyAuditTrail({
  adminDb,
  company_code,
  uid,
  callerUser,
  caller,
  targetUid,
  safeUpdates,
}: {
  adminDb: Firestore;
  company_code: string;
  uid: string;
  callerUser?: any;
  caller?: any;
  targetUid: string;
  safeUpdates: Record<string, any>;
}): Promise<void> {
  let callerUserObj = callerUser || caller;
  if (!callerUserObj && uid) {
    const callerDoc = await adminDb.collection("Users").doc(uid).get();
    callerUserObj = callerDoc.exists ? callerDoc.data() : null;
  }
  const callerBranchUid = actorBranchUid(callerUserObj);

  const auditRef = adminDb.collection("Companies").doc(company_code).collection("AuditTrailLogs").doc();
  await auditRef.set({
    event_type: "UPDATE_STAFF", operator_id: uid, target_uid: targetUid, changes: safeUpdates,
    timestamp: FieldValue.serverTimestamp(),
    branch_uid: callerBranchUid,
  });
}

export async function logStaffFieldChanges({
  company_code,
  uid,
  targetUid,
  rankChanged,
  prevRank,
  newRank,
  approvedChanged,
  prevApproved,
  newApproved,
  customPermsChanged,
  prevCustomPerms,
  newCustomPerms,
}: {
  company_code: string;
  uid: string;
  targetUid: string;
  rankChanged: boolean;
  prevRank: any;
  newRank: any;
  approvedChanged: boolean;
  prevApproved: any;
  newApproved: any;
  customPermsChanged: boolean;
  prevCustomPerms: any;
  newCustomPerms: any;
}): Promise<void> {
  if (rankChanged) {
    try {
      await logWORMEvent({
        company_code, operator_uid: uid, actionType: 'UPDATE', targetModule: 'Users.rank',
        targetId: targetUid, reason: '직원 직급 변경',
        changesBefore: { rank: prevRank }, changesAfter: { rank: newRank },
      });
    } catch (e) { console.error('[WORM] Rank update log failed:', e); }
  }
  if (approvedChanged) {
    try {
      await logWORMEvent({
        company_code, operator_uid: uid, actionType: 'UPDATE', targetModule: 'Users.is_approved',
        targetId: targetUid, reason: '직원 승인 상태 변경',
        changesBefore: { is_approved: prevApproved }, changesAfter: { is_approved: newApproved },
      });
    } catch (e) { console.error('[WORM] Approval update log failed:', e); }
  }
  if (customPermsChanged) {
    try {
      await logWORMEvent({
        company_code, operator_uid: uid, actionType: 'UPDATE', targetModule: 'CustomPermissions',
        targetId: targetUid,
        changesBefore: { custom_permissions: prevCustomPerms },
        changesAfter: { custom_permissions: newCustomPerms },
      });
    } catch (e) { console.error('[WORM] Custom permissions update log failed:', e); }
  }
}


