import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { findAccount } from '@/lib/finance/accountChart';
import { isExpenseDoc } from './expenseDoc';

export interface CreateApprovalOptions {
  cardTransactionId?: string;
  alreadySpent?: boolean;
}

/**
 * 결재(기안) 상신 로직 (서버 멱등성 검증 포함)
 */
export async function createApprovalRequest(
  company_code: string,
  payload: any,
  requesterUid: string,
  options?: CreateApprovalOptions
) {
  const db = getAdminDb();

  if (isExpenseDoc(payload)) {
    const rawAmount = payload.amount;
    const numAmount = typeof rawAmount === 'number' ? rawAmount : Number(rawAmount);
    const isInvalid = rawAmount === null || rawAmount === undefined || rawAmount === '' ||
      typeof rawAmount === 'boolean' || isNaN(numAmount) || !Number.isInteger(numAmount) || numAmount <= 0;
    if (isInvalid) {
      const err: any = new Error('지출결의서는 1원 이상의 양의 정수 금액이어야 합니다.');
      err.status = 400;
      throw err;
    }
  }

  const isEnterpriseAuto = isExpenseDoc(payload) ? false : Boolean(payload.is_enterprise_auto);

  const targetCollection = isEnterpriseAuto
    ? 'Workflow_Docs'
    : payload.doc_type === '휴가신청서'
    ? 'LeaveRequests'
    : 'Approvals';

  const idempotencyKey = payload.idempotency_key;
  if (idempotencyKey) {
    const existingSnap = await db.collection('Companies').doc(company_code).collection(targetCollection).where('idempotency_key', '==', idempotencyKey).limit(1).get();
    if (!existingSnap.empty) {
      return { id: existingSnap.docs[0].id, isDuplicate: true };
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

  let budgetResult: any = null;
  if (isExpenseDoc(payload)) {
    const { prepareExpenseBudget } = await import('@/services/budget/expenseBudgetGate');
    budgetResult = await prepareExpenseBudget(db, company_code, requesterUid, payload, options);
    payload.department_id = budgetResult.department_id;
    payload.date = budgetResult.date;
    if (budgetResult.appendApprover) {
      payload.approval_line = [...(payload.approval_line || []), budgetResult.appendApprover];
    }
  }

  // 결재선이 비어있거나 없는 경우 1인 회사 / 단독 결재 지원 (대표 자동 채움, 기안자 본인이 대표면 단순 결재 유지)
  if ((!payload.approval_line || payload.approval_line.length === 0) && !isEnterpriseAuto && payload.doc_type !== '휴가신청서') {
    const ceoSnap = await db.collection('Users').where('company_code', '==', company_code).where('rank', '==', '대표').limit(1).get();
    let ceo = ceoSnap.docs[0] || (await db.collection('Users').where('company_code', '==', company_code).where('role', '==', 'master').limit(1).get()).docs[0];
    if (ceo && ceo.id !== requesterUid) {
      payload.approval_line = [{
        uid: ceo.id, approverUid: ceo.id, name: ceo.data().user_name || '대표',
        rank: ceo.data().rank || (ceo.data().role === 'master' ? '대표' : '대표'), status: 'PENDING'
      }];
    }
  }

  // 휴가신청서의 경우 prepareLeaveRequest를 통한 유효성 및 잔여 검증
  let preparedLeaveData: any = null;
  if (payload.doc_type === '휴가신청서') {
    const { prepareLeaveRequest } = await import('@/services/leave/prepareLeaveRequest');
    const prepared = await prepareLeaveRequest({
      company_code,
      requesterUid,
      payload,
      options: { firestore: db },
    });
    preparedLeaveData = prepared.data;
  }

  const nowIso = new Date().toISOString();
  let data: any;

  if (preparedLeaveData) {
    data = {
      doc_type: '휴가신청서',
      title: payload.title || '휴가신청서',
      approval_line: Array.isArray(payload.approval_line) ? payload.approval_line : [],
      idempotency_key: idempotencyKey,
      requester_uid: requesterUid,
      uid: requesterUid,
      employee_name: preparedLeaveData.employee_name,
      type: preparedLeaveData.type,
      leave_bucket: preparedLeaveData.leave_bucket,
      leave_hours: preparedLeaveData.leave_hours,
      start_date: preparedLeaveData.start_date,
      end_date: preparedLeaveData.end_date,
      reason: preparedLeaveData.reason,
      status: 'PENDING',
      current_step_index: 0,
      pending_since: nowIso,
      holiday_check: preparedLeaveData.holiday_check,
      branch: payload.branch || null,
      is_enterprise_auto: Boolean(payload.is_enterprise_auto),
      created_at: FieldValue.serverTimestamp(),
    };
  } else {
    // 1. accountChart 8xx 비용 계정 검증
    let sanitizedAccountCode: string | null = null;
    if (payload.account_code) {
      const codeStr = String(payload.account_code);
      const acc = findAccount(codeStr);
      if (acc && acc.category === '비용' && acc.code.startsWith('8')) {
        sanitizedAccountCode = acc.code;
      }
    }

    // 2. 허용 필드 화이트리스트 추출 (payload.card_transaction_id는 무조건 제거)
    const allowedData: Record<string, any> = {
      doc_type: payload.doc_type || '기안서',
      title: payload.title || '',
      content: payload.content || '',
      amount: payload.amount !== undefined ? (payload.amount === null ? null : Number(payload.amount)) : null,
      branch: payload.branch || null,
      approval_line: Array.isArray(payload.approval_line) ? payload.approval_line : [],
      idempotency_key: idempotencyKey || null,
      account_code: sanitizedAccountCode,
      is_enterprise_auto: isEnterpriseAuto,
      // 화면/기존 클라이언트(useApprovalFormSubmit, approvalActions 등)가 보내는 필드들
      attached_file_url: payload.attached_file_url || null,
      requester_stamp_url: payload.requester_stamp_url || null,
      requester_name: payload.requester_name || null,
      leave_type: payload.leave_type || null,
      start_date: payload.start_date || '',
      end_date: payload.end_date || '',
      reason: payload.reason || '',
      comments: Array.isArray(payload.comments) ? payload.comments : [],
      doc_title: payload.doc_title || null,
      total_amount: payload.total_amount !== undefined ? (payload.total_amount === null ? null : Number(payload.total_amount)) : null,
      current_step_order: payload.current_step_order !== undefined ? payload.current_step_order : null,
      total_steps: payload.total_steps !== undefined ? payload.total_steps : null,
      company_code: company_code,
      employee_name: payload.employee_name || null,
      leave_hours: payload.leave_hours !== undefined ? payload.leave_hours : null,
      type: payload.type || null,
      category: payload.category || null,
      date: payload.date || null,
      memo: payload.memo || null,
      department_id: budgetResult?.department_id ?? (payload.department_id || null),
      budget_check: budgetResult?.budget_check ?? null,
      budget_override: budgetResult?.budget_override ?? null,
    };

    if (options?.cardTransactionId) {
      allowedData.card_transaction_id = options.cardTransactionId;
    }

    data = {
      ...allowedData,
      requester_uid: requesterUid,
      uid: requesterUid,
      status: isEnterpriseAuto ? 'IN_PROGRESS' : 'PENDING',
      current_step_index: 0,
      pending_since: nowIso,
      created_at: FieldValue.serverTimestamp(),
    };
  }

  const docRef = await db.collection('Companies').doc(company_code).collection(targetCollection).add(data);
  return { id: docRef.id, budget_check: budgetResult?.budget_check };
}
