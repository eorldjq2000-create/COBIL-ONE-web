export interface ExpenseDocCandidate {
  doc_type?: string | null;
  type?: string | null;
  [key: string]: unknown;
}

const EXPENSE_DOC_TYPES = new Set(['지출결의서', 'EXPENSE']);

/**
 * 지출결의 문서 판정 (단일 기준)
 * doc_type 또는 type이 '지출결의서' 또는 'EXPENSE'인 경우에만 true 반환 (제목 기반 판정 금지)
 */
export function isExpenseDoc(doc?: ExpenseDocCandidate | null): boolean {
  if (!doc) return false;
  const rawType = doc.doc_type ?? doc.type;
  if (typeof rawType !== 'string') return false;
  return EXPENSE_DOC_TYPES.has(rawType.trim());
}

/**
 * 직권 연쇄 차단 검증: 요청의 expected_step_index와 현재 문서 단계 비교
 */
export function assertExpectedStepIndex(
  currentStepIndex: number,
  expectedStepIndex?: number | null
): void {
  if (expectedStepIndex !== undefined && expectedStepIndex !== null) {
    const expIdx = Number(expectedStepIndex);
    if (!isNaN(expIdx) && expIdx !== currentStepIndex) {
      const err: any = new Error('이미 처리된 단계이거나 결재 단계가 변경되었습니다.');
      err.status = 409;
      err.code = 'STEP_ALREADY_PROCESSED';
      throw err;
    }
  }
}

/**
 * 승인된 지출결의서 회계 전표 자동 생성 헬퍼
 */
export async function postApprovedExpenseJournal(
  db: any,
  t: FirebaseFirestore.Transaction,
  company_code: string,
  data: Record<string, any>,
  approverUid: string,
  docId: string,
  posted: any[]
): Promise<void> {
  const { FinanceService } = await import('../finance.service');
  const res = await FinanceService.createApprovedExpenseAndJournalInTransaction(db, t, company_code, {
    title: data.title || '지출결의',
    category: data.category || '지출결의',
    amount: data.amount || 0,
    date: data.date,
    branch: data.branch,
    memo: data.reason || data.memo,
    created_by: data.requester_uid || approverUid,
    approval_doc_id: docId,
    account_code: data.account_code,
    department_id: data.department_id ?? null,
  });
  if (res?.posting) posted.push(res.posting);
}
