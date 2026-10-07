import { FieldValue } from 'firebase-admin/firestore';
import { findAccount } from '@/lib/finance/accountChart';

// approvalCreation 의 일반 결재 문서 조립부(동작 동일 — 200줄 확보용 추출)
export function buildGeneralApprovalDoc(p: {
  payload: any;
  company_code: string;
  requesterUid: string;
  idempotencyKey?: string | null;
  reqHash: string | null;
  isEnterpriseAuto: boolean;
  budgetResult: any;
  cardTransactionId?: string;
  pendingUids: string[];
  nowIso: string;
}): Record<string, any> {
  const { payload, company_code, requesterUid, idempotencyKey, reqHash, isEnterpriseAuto, budgetResult, pendingUids, nowIso } = p;
  let sanitizedAccountCode: string | null = null;
  if (payload.account_code) {
    const acc = findAccount(String(payload.account_code));
    if (acc && acc.category === '비용' && acc.code.startsWith('8')) sanitizedAccountCode = acc.code;
  }

  const allowedData: Record<string, any> = {
    doc_type: payload.doc_type || '기안서', title: payload.title || '', content: payload.content || '',
    amount: payload.amount !== undefined ? (payload.amount === null ? null : Number(payload.amount)) : null,
    branch: payload.branch || null, approval_line: Array.isArray(payload.approval_line) ? payload.approval_line : [],
    idempotency_key: idempotencyKey || null, request_hash: reqHash, account_code: sanitizedAccountCode,
    is_enterprise_auto: isEnterpriseAuto, attached_file_url: payload.attached_file_url || null,
    requester_stamp_url: payload.requester_stamp_url || null, requester_name: payload.requester_name || null,
    leave_type: payload.leave_type || null, start_date: payload.start_date || '', end_date: payload.end_date || '',
    reason: payload.reason || '', comments: Array.isArray(payload.comments) ? payload.comments : [],
    doc_title: payload.doc_title || null, total_amount: payload.total_amount ? Number(payload.total_amount) : null,
    current_step_order: payload.current_step_order ?? null, total_steps: payload.total_steps ?? null,
    company_code, employee_name: payload.employee_name || null,
    leave_hours: payload.leave_hours ?? null, type: payload.type || null, category: payload.category || null,
    date: payload.date || null, memo: payload.memo || null,
    department_id: budgetResult?.department_id ?? (payload.department_id || null),
    budget_check: budgetResult?.budget_check ?? null, budget_override: budgetResult?.budget_override ?? null,
  };
  if (p.cardTransactionId) allowedData.card_transaction_id = p.cardTransactionId;

  return {
    ...allowedData, requester_uid: requesterUid, uid: requesterUid,
    status: isEnterpriseAuto ? 'IN_PROGRESS' : 'PENDING',
    current_step_index: 0, pending_since: nowIso, pending_uids: pendingUids,
    created_at: FieldValue.serverTimestamp(),
  };
}
