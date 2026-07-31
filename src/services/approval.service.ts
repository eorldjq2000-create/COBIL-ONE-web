import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export const approvalService = {
  /**
   * 결재(기안) 상신 로직
   */
  async createRequest(companyCode: string, payload: any, requesterUid: string) {
    const db = getAdminDb();
    
    const data = {
      ...payload,
      createdAt: FieldValue.serverTimestamp(),
      status: 'PENDING',
      requesterUid // BOLA 방어: 서버에서 주입
    };

    const docRef = await db.collection('Companies').doc(companyCode).collection('Approvals').add(data);
    return { id: docRef.id };
  },

  /**
   * 결재 승인 처리 및 알림 생성 (단일 트랜잭션)
   */
  async approveRequest(companyCode: string, approvalId: string, approverUid: string, comment?: string) {
    const db = getAdminDb();
    const docRef = db.collection('Companies').doc(companyCode).collection('Approvals').doc(approvalId);

    return db.runTransaction(async (t) => {
      const doc = await t.get(docRef);
      if (!doc.exists) throw new Error('결재 문서를 찾을 수 없습니다.');
      
      const data = doc.data()!;
      if (data.status !== 'PENDING') throw new Error('이미 처리된 결재입니다.');

      // BOLA 검증: 현재 사용자가 결재선(approvers)에 포함되어 있는지 확인
      // (단순화를 위해 approverUid가 approvers 배열에 있는지 확인하는 로직 가정)
      const isApprover = data.approvers?.some((a: any) => a.uid === approverUid);
      if (!isApprover && data.requesterUid !== approverUid) { // requester 본인 전결 등 엣지케이스 고려
         throw new Error('결재 권한이 없습니다.');
      }

      t.update(docRef, {
        status: 'APPROVED',
        approvedAt: FieldValue.serverTimestamp(),
        approvedBy: approverUid,
        comment: comment || null
      });

      // 알림 생성
      const notifRef = db.collection('Companies').doc(companyCode).collection('Notifications').doc();
      t.set(notifRef, {
        type: 'APPROVAL_APPROVED',
        targetUid: data.requesterUid,
        approvalId,
        title: '결재가 승인되었습니다.',
        createdAt: FieldValue.serverTimestamp(),
        read: false
      });

      return { success: true };
    });
  }
};
