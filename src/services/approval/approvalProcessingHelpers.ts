import { FieldValue } from 'firebase-admin/firestore';
import { ApprovalPolicyConfig } from '@/types/approvalPolicy';
import { RankType } from '@/constants/rankWeight';
import { isParallelStep } from '@/lib/approval/lineHelpers';

export const ALREADY_COMPLETED_RESULT = {
  success: true,
  code: 'ALREADY_COMPLETED',
  message: '이미 다른 결재자에 의해 합의가 완료된 단계입니다.',
  stepDone: true,
} as const;

export function isSignatureRequired(policy: ApprovalPolicyConfig, docType: string, amount: number): boolean {
  const effectiveMode = policy.form_policies?.[docType] || policy.signPolicyMode;
  if (effectiveMode === 'SIGNATURE_REQUIRED') return true;
  if (effectiveMode === 'AMOUNT_THRESHOLD') return amount >= policy.thresholdAmount;
  return false;
}

/** 이미 승인된 ANY(합의) 단계에 이 결재자가 들어 있었는지 */
export function findApprovedAnyStep(steps: any[], approverUid: string) {
  return steps.find((s: any) =>
    isParallelStep(s) && s.mode === 'ANY' && s.status === 'APPROVED' && s.approvers.some((a: any) => a.uid === approverUid)
  );
}

export interface ApproverInfo {
  data: Record<string, any>;
  rank: RankType;
  role: string;
}

/** 트랜잭션 안에서 결재자 계정을 읽고 같은 회사·승인된 계정인지 확인한다 */
export async function loadApproverInTx(
  t: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
  company_code: string,
  approverUid: string
): Promise<ApproverInfo> {
  const snap = await t.get(db.collection('Users').doc(approverUid));
  const data = snap.data() || {};
  if (data.company_code && data.company_code !== company_code) {
    throw Object.assign(new Error('타 회사의 사용자 문서입니다.'), { status: 403 });
  }
  if (data.is_approved !== true) {
    throw Object.assign(new Error('미승인 계정은 결재를 수행할 수 없습니다.'), { status: 403 });
  }
  return { data, rank: (data.rank as RankType) || '사원', role: data.role || 'STAFF' };
}

/** 법인카드 경비 청구 상태를 결재 결과에 맞춰 갱신한다 */
export function updateCardClaim(
  t: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
  company_code: string,
  data: Record<string, any>,
  outcome: 'APPROVED' | 'REJECTED'
) {
  if (!data.card_transaction_id) return;
  const ref = db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id);
  const updates = outcome === 'APPROVED'
    ? { claimStatus: 'APPROVED', updated_at: FieldValue.serverTimestamp() }
    : { claimStatus: 'APPROVAL_NEEDED', claim_attempt: FieldValue.increment(1), updated_at: FieldValue.serverTimestamp() };
  t.set(ref, updates, { merge: true });
}
