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

  // 결재선이 비어있거나 없는 경우 1인 회사 / 단독 결재 지원 (대표 자동 채움)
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
    if (ceo) {
      payload.approval_line = [{
        uid: ceo.id,
        name: ceo.data().user_name || '대표',
        rank: ceo.data().rank || (ceo.data().role === 'master' ? '대표' : '대표'),
        status: 'PENDING'
      }];
    }
  }

  const data = {
    ...payload,
    created_at: FieldValue.serverTimestamp(),
    status: payload.is_enterprise_auto ? 'IN_PROGRESS' : 'PENDING',
    requester_uid: requesterUid // BOLA 방어: 서버에서 주입
  };

  const docRef = await db.collection('Companies').doc(company_code).collection(targetCollection).add(data);
  return { id: docRef.id };
}
