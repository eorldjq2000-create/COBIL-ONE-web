import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateTimeString } from '@/lib/kst';
import {
  EhsReviewItem,
  ReviewStatus,
  ReviewChecklistItem,
  ReviewSignature,
  EhsAttachment,
} from '@/lib/ehs/types';
import { assertValidReviewTransition } from '@/lib/ehs/transitions';
import { scopeEhsQuery, filterEhsByScope } from '@/lib/ehs/branchScope';
import { isExecutiveApprover } from '@/lib/ehs/permissions';
import { validateEhsAccountingDate } from '@/lib/ehs/accounting';
import type { AppUserData } from '@/lib/api-auth';

export interface CreateReviewParams {
  target_period: string;
  review_date: string;
  summary: string;
  checklist?: ReviewChecklistItem[];
  budget_executed_amount?: number;
  accounting_voucher_date?: string;
  branch_uid?: string;
  attachments?: EhsAttachment[];
}

export interface SignReviewParams {
  statement: string;
  budget_executed_amount?: number;
  accounting_voucher_date?: string;
}

export async function getReviews(company_code: string, branchScope: 'ALL' | string[]): Promise<EhsReviewItem[]> {
  const db = getAdminDb();
  const coll = db.collection('Companies').doc(company_code).collection('ehs_reviews');
  const snap = await scopeEhsQuery(coll, branchScope).get();
  const items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as EhsReviewItem));
  return filterEhsByScope(items, branchScope).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

export async function getReviewById(company_code: string, id: string): Promise<EhsReviewItem | null> {
  const db = getAdminDb();
  const docSnap = await db.collection('Companies').doc(company_code).collection('ehs_reviews').doc(id).get();
  if (!docSnap.exists) return null;
  return { id: docSnap.id, ...docSnap.data() } as EhsReviewItem;
}

export async function createReview(
  company_code: string,
  params: CreateReviewParams,
  operator: AppUserData
): Promise<EhsReviewItem> {
  const db = getAdminDb();
  const now = toKstDateTimeString();
  const docRef = db.collection('Companies').doc(company_code).collection('ehs_reviews').doc();

  if (params.accounting_voucher_date) {
    await validateEhsAccountingDate(db, company_code, params.accounting_voucher_date);
  }

  const branchUid = params.branch_uid || operator.branch_code || operator.branch || 'HQ';
  const initialStatus: ReviewStatus = 'DRAFT';

  const newItem: EhsReviewItem = {
    id: docRef.id,
    company_code,
    branch_uid: branchUid,
    target_period: params.target_period,
    review_date: params.review_date,
    reviewer_id: operator.uid,
    reviewer_name: operator.user_name || operator.name || '경영책임자',
    reviewer_rank: String(operator.rank || operator.position_name || '대표'),
    summary: params.summary,
    checklist: params.checklist || [],
    budget_executed_amount: params.budget_executed_amount ?? 0,
    accounting_voucher_date: params.accounting_voucher_date,
    status: initialStatus,
    attachments: params.attachments || [],
    history: [{
      at: now,
      by: operator.uid,
      by_name: operator.user_name || operator.name,
      action: 'CREATE',
      to_status: initialStatus,
      comment: '반기 점검 기록 초안 작성',
    }],
    created_at: now,
    updated_at: now,
  };

  await docRef.set(newItem);
  return newItem;
}

export async function signReview(
  company_code: string,
  id: string,
  params: SignReviewParams,
  operator: AppUserData
): Promise<EhsReviewItem> {
  if (!isExecutiveApprover(operator)) {
    throw new Error('경영책임자 또는 대표 권한만 반기 점검에 서명할 수 있습니다.');
  }

  const db = getAdminDb();
  const docRef = db.collection('Companies').doc(company_code).collection('ehs_reviews').doc(id);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) throw new Error('반기 점검 기록을 찾을 수 없습니다.');
    const current = snap.data() as EhsReviewItem;
    const now = toKstDateTimeString();

    const voucherDate = params.accounting_voucher_date ?? current.accounting_voucher_date;
    if (voucherDate) {
      await validateEhsAccountingDate(db, company_code, voucherDate, tx);
    }

    const fromStatus = current.status;
    const toStatus: ReviewStatus = 'SIGNED';
    assertValidReviewTransition(fromStatus, toStatus);

    const signature: ReviewSignature = {
      signed_at: now,
      signed_by: operator.user_name || operator.name || operator.uid,
      signer_rank: String(operator.rank || operator.position_name || '대표이사'),
      statement: params.statement,
    };

    const updated: EhsReviewItem = {
      ...current,
      budget_executed_amount: params.budget_executed_amount ?? current.budget_executed_amount,
      accounting_voucher_date: voucherDate,
      status: toStatus,
      signature,
      history: [
        ...(current.history || []),
        {
          at: now,
          by: operator.uid,
          by_name: operator.user_name || operator.name,
          action: 'SIGN',
          from_status: fromStatus,
          to_status: toStatus,
          comment: `경영책임자 서명 완료: ${signature.statement}`,
        },
      ],
      updated_at: now,
    };

    tx.set(docRef, updated);
    return updated;
  });
}
