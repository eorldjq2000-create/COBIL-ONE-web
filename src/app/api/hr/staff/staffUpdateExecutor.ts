import { FieldValue, Firestore, DocumentSnapshot } from "firebase-admin/firestore";
import { logWORMEvent } from "@/lib/audit/wormLogger";

export interface ExecuteStaffUpdateParams {
  adminDb: Firestore;
  company_code: string;
  uid: string;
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
  targetUid,
  targetUserDoc,
  safeUpdates,
  updates,
  prevWorkType,
  isTransitioningToRestricted,
}: ExecuteStaffUpdateParams) {
  const targetUserRef = targetUserDoc.ref;
  const batch = adminDb.batch();

  const changesBefore: any = {
    rank: targetUserDoc.data()?.rank,
    work_type: prevWorkType,
    dept_ids: targetUserDoc.data()?.dept_ids,
    custom_permissions: targetUserDoc.data()?.custom_permissions,
    join_date: targetUserDoc.data()?.join_date,
  };

  if (isTransitioningToRestricted) {
    safeUpdates.rank = '사원';
    safeUpdates.permission_level = 1;
    safeUpdates.dept_ids = [];
    safeUpdates.custom_permissions = FieldValue.delete();

    // 소속 부서들 cleanup
    const prevDeptIds: string[] = Array.isArray(targetUserDoc.data()?.dept_ids)
      ? targetUserDoc.data()?.dept_ids
      : [];
    if (prevDeptIds.length > 0) {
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
  }

  batch.update(targetUserRef, safeUpdates);
  await batch.commit();

  const updatedTargetDoc = await targetUserRef.get();
  const changesAfter: any = {
    rank: updatedTargetDoc.data()?.rank,
    work_type: updatedTargetDoc.data()?.work_type,
    dept_ids: updatedTargetDoc.data()?.dept_ids,
    custom_permissions: updatedTargetDoc.data()?.custom_permissions,
    join_date: updatedTargetDoc.data()?.join_date,
  };

  // WORM 감사 로그 기록
  if (isTransitioningToRestricted) {
    try {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'Users',
        targetId: targetUid,
        changesBefore,
        changesAfter,
      });
    } catch (e) {
      console.error('[WORM] Transition to restricted log failed:', e);
    }
  } else if (updates.custom_permissions !== undefined) {
    try {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'CustomPermissions',
        targetId: targetUid,
        changesBefore: { custom_permissions: targetUserDoc.data()?.custom_permissions },
        changesAfter: { custom_permissions: updates.custom_permissions },
      });
    } catch (e) {
      console.error('[WORM] Custom permissions update log failed:', e);
    }
  }

  if (updates.join_date !== undefined) {
    const prevJoinDate = targetUserDoc.data()?.join_date ?? null;
    const newJoinDate = updatedTargetDoc.data()?.join_date ?? null;
    if (prevJoinDate !== newJoinDate) {
      try {
        await logWORMEvent({
          company_code,
          operator_uid: uid,
          actionType: 'UPDATE',
          targetModule: 'Users.join_date',
          targetId: targetUid,
          reason: '직원 입사일 변경',
          changesBefore: { join_date: prevJoinDate },
          changesAfter: { join_date: newJoinDate },
        });
      } catch (e) {
        console.error('[WORM] Join date update log failed:', e);
      }
    }
  }

  // 레거시 감사 로그 (Audit Trail)
  const auditRef = adminDb.collection("Companies").doc(company_code).collection("AuditTrailLogs").doc();
  await auditRef.set({
    event_type: "UPDATE_STAFF",
    operator_id: uid,
    target_uid: targetUid,
    changes: safeUpdates,
    timestamp: FieldValue.serverTimestamp(),
  });
}
