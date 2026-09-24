import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

/**
 * 결재(기안) 상신 로직 (서버 멱등성 검증 포함)
 */
export async function createApprovalRequest(company_code: string, payload: any, requesterUid: string) {
  const db = getAdminDb();

  const targetCollection = payload.is_enterprise_auto
    ? 'Workflow_Docs'
    : payload.doc_type === '휴가신청서'
    ? 'LeaveRequests'
    : 'Approvals';

  const idempotencyKey = payload.idempotency_key;
  if (idempotencyKey) {
    const existingSnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection(targetCollection)
      .where('idempotency_key', '==', idempotencyKey)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const existingDoc = existingSnap.docs[0];
      return { id: existingDoc.id, isDuplicate: true };
    }
  }

  // 결재선 검증: 기안자 본인이 결재자로 들어 있으면 400, 각 단계에 approverUid가 없거나 같은 회사 소속이 아니면 400
  if (Array.isArray(payload.approval_line) && payload.approval_line.length > 0) {
    for (const step of payload.approval_line) {
      const stepApproverUid = step.approverUid || step.uid;
      if (!stepApproverUid) {
        const err: any = new Error('결재선 결재자 ID(approverUid)가 누락되었습니다.');
        err.status = 400;
        throw err;
      }
      if (stepApproverUid === requesterUid) {
        const err: any = new Error('기안자 본인은 결재선에 포함될 수 없습니다.');
        err.status = 400;
        throw err;
      }
      const approverDoc = await db.collection('Users').doc(stepApproverUid).get();
      if (!approverDoc.exists || approverDoc.data()?.company_code !== company_code) {
        const err: any = new Error('결재자가 존재하지 않거나 동일 회사 소속이 아닙니다.');
        err.status = 400;
        throw err;
      }
    }
  }

  // 결재선이 비어있거나 없는 경우 1인 회사 / 단독 결재 지원 (대표 자동 채움, 기안자 본인이 대표면 단순 결재 유지)
  if ((!payload.approval_line || payload.approval_line.length === 0) && !payload.is_enterprise_auto && payload.doc_type !== '휴가신청서') {
    const ceoSnap = await db.collection('Users')
      .where('company_code', '==', company_code)
      .where('rank', '==', '대표')
      .limit(1).get();
    let ceo = ceoSnap.docs[0];
    if (!ceo) {
      const masterSnap = await db.collection('Users')
        .where('company_code', '==', company_code)
        .where('role', '==', 'master')
        .limit(1).get();
      ceo = masterSnap.docs[0];
    }
    if (ceo && ceo.id !== requesterUid) {
      payload.approval_line = [{
        uid: ceo.id,
        approverUid: ceo.id,
        name: ceo.data().user_name || '대표',
        rank: ceo.data().rank || (ceo.data().role === 'master' ? '대표' : '대표'),
        status: 'PENDING'
      }];
    }
  }

  const nowIso = new Date().toISOString();
  const data = {
    ...payload,
    requester_uid: requesterUid, // 서버 강제 덮어쓰기
    uid: requesterUid,           // 대상자(휴가 등)도 신청자 본인으로 서버 강제 덮어쓰기
    status: payload.is_enterprise_auto ? 'IN_PROGRESS' : 'PENDING', // 서버 강제 덮어쓰기
    current_step_index: 0,       // 서버 강제 덮어쓰기
    pending_since: nowIso,       // 서버 시각으로 강제 덮어쓰기
    created_at: FieldValue.serverTimestamp() // 서버 강제 덮어쓰기
  };

  const docRef = await db.collection('Companies').doc(company_code).collection(targetCollection).add(data);
  return { id: docRef.id };
}
