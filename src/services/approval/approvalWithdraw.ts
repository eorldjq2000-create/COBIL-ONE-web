import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { prepareLeaveRequest } from '@/services/leave/prepareLeaveRequest';

export class ApprovalWithdrawError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number = 400, code?: string) {
    super(message);
    this.name = 'ApprovalWithdrawError';
    this.status = status;
    this.code = code;
  }
}

export async function withdrawApprovalRequest(
  company_code: string, collectionName: string, approvalId: string,
  userUid: string, comment?: string, actualRequesterStr?: string
) {
  const allowed = ['Approvals', 'LeaveRequests', 'Workflow_Docs'];
  if (!collectionName || !allowed.includes(collectionName)) {
    throw new ApprovalWithdrawError('허용되지 않은 결재 대상 컬렉션입니다.', 400);
  }

  const db = getAdminDb();
  const docRef = db.collection('Companies').doc(company_code).collection(collectionName).doc(approvalId);

  return await db.runTransaction(async (t: any) => {
    const docSnap = await t.get(docRef);
    if (!docSnap.exists) {
      throw new ApprovalWithdrawError('결재 문서를 찾을 수 없습니다.', 400);
    }
    const data = docSnap.data();
    const docRequester = data.requester_uid || data.uid;
    if (!docRequester || docRequester !== userUid) {
      throw new ApprovalWithdrawError('기안자 본인만 결재를 회수할 수 있습니다.', 403, 'FORBIDDEN');
    }

    const isPendingOrProgress = data.status === 'PENDING' || data.status === 'IN_PROGRESS';
    let hasActed = false;

    if (collectionName === 'Workflow_Docs') {
      const order = data.current_step_order || 1;
      const line = Array.isArray(data.approval_line) ? data.approval_line : [];
      hasActed = order > 1 || line.some((s: any) => s.status && s.status !== 'PENDING');
    } else {
      const stepIdx = data.current_step_index || 0;
      const line = Array.isArray(data.approval_line) ? data.approval_line : [];
      hasActed = stepIdx > 0 || line.some((s: any) => s.status && s.status !== 'PENDING');
    }

    if (!isPendingOrProgress || hasActed) {
      throw new ApprovalWithdrawError(
        '이미 결재가 진행 중이거나 처리 완료되어 회수할 수 없습니다.',
        409,
        'ALREADY_IN_REVIEW'
      );
    }

    const withdrawComment = {
      author: actualRequesterStr || data.requester_name || data.employee_name || '기안자',
      text: comment || '결재를 회수하였습니다.',
      action: 'WITHDRAW',
      time: new Date().toISOString()
    };

    t.update(docRef, {
      status: 'WITHDRAWN',
      withdrawn_at: FieldValue.serverTimestamp(),
      withdrawn_by: userUid,
      comments: FieldValue.arrayUnion(withdrawComment),
      updated_at: FieldValue.serverTimestamp()
    });

    if (data.card_transaction_id) {
      const cardTxRef = db.collection('Companies').doc(company_code)
        .collection('CardTransactions').doc(data.card_transaction_id);
      t.set(cardTxRef, { claimStatus: 'APPROVAL_NEEDED', updated_at: FieldValue.serverTimestamp() }, { merge: true });
    }

    return { success: true, status: 'WITHDRAWN' };
  });
}

export async function resubmitApprovalRequest(
  company_code: string, collectionName: string, approvalId: string,
  userUid: string, updates?: Record<string, any>, comment?: string, actualRequesterStr?: string
) {
  if (collectionName === 'Workflow_Docs') {
    throw new ApprovalWithdrawError('Workflow_Docs 재상신은 지원되지 않습니다.', 400, 'NOT_SUPPORTED');
  }
  const allowed = ['Approvals', 'LeaveRequests'];
  if (!collectionName || !allowed.includes(collectionName)) {
    throw new ApprovalWithdrawError('허용되지 않은 결재 대상 컬렉션입니다.', 400);
  }

  const db = getAdminDb();
  const docRef = db.collection('Companies').doc(company_code).collection(collectionName).doc(approvalId);

  return await db.runTransaction(async (t: any) => {
    const docSnap = await t.get(docRef);
    if (!docSnap.exists) {
      throw new ApprovalWithdrawError('결재 문서를 찾을 수 없습니다.', 400);
    }
    const data = docSnap.data();
    const docRequester = data.requester_uid || data.uid;
    if (!docRequester || docRequester !== userUid) {
      throw new ApprovalWithdrawError('기안자 본인만 재상신할 수 있습니다.', 403, 'FORBIDDEN');
    }

    if (data.status === 'APPROVED' || data.status === 'COMPLETED') {
      throw new ApprovalWithdrawError('승인 완료된 문서는 재상신할 수 없습니다.', 409, 'ALREADY_APPROVED');
    }

    if (data.status !== 'REJECTED' && data.status !== 'WITHDRAWN') {
      throw new ApprovalWithdrawError('반려 또는 회수된 문서만 재상신할 수 있습니다.', 409, 'INVALID_STATUS');
    }

    const line = Array.isArray(data.approval_line) ? data.approval_line : [];
    const resetLine = line.map((step: any) => {
      const copy = { ...step, status: 'PENDING' };
      delete copy.stamp_url;
      delete copy.actual_approver_name;
      delete copy.skip_reason;
      delete copy.actedAt;
      delete copy.comment;
      return copy;
    });

    const resubmitComment = {
      author: actualRequesterStr || data.requester_name || data.employee_name || '기안자',
      text: comment || '문서를 보완하여 재상신하였습니다.',
      action: 'RESUBMIT',
      time: new Date().toISOString()
    };

    const updatePayload: Record<string, any> = {
      status: 'PENDING',
      current_step_index: 0,
      approval_line: resetLine,
      pending_since: new Date().toISOString(),
      resubmitted_count: FieldValue.increment(1),
      comments: FieldValue.arrayUnion(resubmitComment),
      updated_at: FieldValue.serverTimestamp()
    };

    if (collectionName === 'LeaveRequests') {
      const mergedPayload = { ...data, ...(updates || {}), doc_type: '휴가신청서' };
      const prepared = await prepareLeaveRequest({
        company_code,
        requesterUid: userUid,
        payload: mergedPayload,
        options: { firestore: db }
      });
      if (prepared?.data) {
        if (prepared.data.type) updatePayload.type = prepared.data.type;
        if (prepared.data.leave_bucket !== undefined) updatePayload.leave_bucket = prepared.data.leave_bucket;
        if (prepared.data.leave_hours !== undefined) updatePayload.leave_hours = prepared.data.leave_hours;
        if (prepared.data.start_date) updatePayload.start_date = prepared.data.start_date;
        if (prepared.data.end_date) updatePayload.end_date = prepared.data.end_date;
        if (prepared.data.reason !== undefined) updatePayload.reason = prepared.data.reason;
        if (prepared.data.holiday_check) updatePayload.holiday_check = prepared.data.holiday_check;
      }
      if (updates && updates.title !== undefined) {
        updatePayload.title = String(updates.title);
      }
    } else {
      if (updates && typeof updates === 'object') {
        if (updates.title !== undefined) updatePayload.title = String(updates.title);
        if (updates.content !== undefined) updatePayload.content = String(updates.content);
        if (updates.amount !== undefined) {
          updatePayload.amount = updates.amount === null ? null : Number(updates.amount);
        }
      }
    }

    t.update(docRef, updatePayload);

    if (data.card_transaction_id) {
      const cardTxRef = db.collection('Companies').doc(company_code)
        .collection('CardTransactions').doc(data.card_transaction_id);
      t.set(cardTxRef, { claimStatus: 'PENDING_APPROVAL', updated_at: FieldValue.serverTimestamp() }, { merge: true });
    }

    return { success: true, status: 'PENDING' };
  });
}
