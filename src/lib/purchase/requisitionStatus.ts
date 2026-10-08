export type PurchaseRequestStoredStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'RFQ_OPEN'
  | 'AWARDED'
  | 'CANCELED';

export type ApprovalDocStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type EffectiveStatus =
  | PurchaseRequestStoredStatus
  | ApprovalDocStatus
  | 'APPROVAL_MISSING';

export interface PurchaseRequestDoc {
  id?: string;
  pr_id?: string;
  pr_number?: string;
  status: PurchaseRequestStoredStatus | string;
  submit_seq: number;
  created_by: string;
  [key: string]: unknown;
}

export interface ApprovalDoc {
  id?: string;
  status?: string;
  doc_type?: string;
  requester_uid?: string;
  idempotency_key?: string;
  [key: string]: unknown;
}

/**
 * stored가 PENDING_APPROVAL일 때만 Approvals 문서 상태로 파생,
 * 결재 문서가 없거나 status가 없으면 APPROVAL_MISSING 반환.
 * 나머지 저장값은 저장 상태 우선 유지.
 */
export function effectiveStatus(
  stored: PurchaseRequestStoredStatus | string,
  approvalDoc?: ApprovalDoc | null
): EffectiveStatus | string {
  if (stored !== 'PENDING_APPROVAL') {
    return stored;
  }
  if (!approvalDoc || !approvalDoc.status) {
    return 'APPROVAL_MISSING';
  }
  const s = String(approvalDoc.status).toUpperCase();
  if (s === 'PENDING' || s === 'APPROVED' || s === 'REJECTED' || s === 'WITHDRAWN') {
    return s as ApprovalDocStatus;
  }
  return 'APPROVAL_MISSING';
}

/**
 * RFQ 개시 가능 여부 검사 (T13):
 * 1. PR 파생상태가 APPROVED
 * 2. 결재 문서 실존
 * 3. 결재 문서 doc_type === '구매요청서'
 * 4. 결재 문서 requester_uid === PR.created_by
 * 5. 결재 문서 idempotency_key === pr-{prId}-{submitSeq}
 */
export function canOpenRfq(
  pr: PurchaseRequestDoc | null | undefined,
  approvalDoc: ApprovalDoc | null | undefined
): boolean {
  if (!pr || !approvalDoc) {
    return false;
  }
  const derived = effectiveStatus(pr.status, approvalDoc);
  if (derived !== 'APPROVED') {
    return false;
  }
  if (approvalDoc.doc_type !== '구매요청서') {
    return false;
  }
  if (approvalDoc.requester_uid !== pr.created_by) {
    return false;
  }
  const prId = pr.id ?? pr.pr_id;
  if (!prId) {
    return false;
  }
  const expectedKey = `pr-${prId}-${pr.submit_seq}`;
  return approvalDoc.idempotency_key === expectedKey;
}

const TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELED'],
  PENDING: ['APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELED'],
  APPROVED: ['RFQ_OPEN', 'CANCELED'],
  REJECTED: ['CANCELED'],
  WITHDRAWN: ['DRAFT', 'CANCELED'],
  RFQ_OPEN: ['AWARDED', 'CANCELED'],
  AWARDED: [],
  CANCELED: [],
  APPROVAL_MISSING: ['CANCELED'],
};

/**
 * 상태 전이 허용 여부 판별
 */
export function canTransition(
  from: EffectiveStatus | string,
  to: EffectiveStatus | string
): boolean {
  const allowed = TRANSITIONS[from];
  if (!allowed) {
    return false;
  }
  return allowed.includes(to);
}
