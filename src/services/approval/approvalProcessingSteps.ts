import { FieldValue } from 'firebase-admin/firestore';
import { resolveApproverAuth } from './approvalAuth';
import { computeApprovalContentHash } from './approvalContentHash';
import { isExpenseDoc, postApprovedExpenseJournal } from './expenseDoc';
import { applyParallelAction } from './approvalParallel';
import { calculatePendingUids } from './approvalCreationParallel';
import { buildApprovalNotice } from './approvalNotify';
import { verifyLeaveBalanceInTransaction } from './approvalLeaveBalance';
import { loadApproverInTx, updateCardClaim } from './approvalProcessingHelpers';

export interface StepCtx {
  t: FirebaseFirestore.Transaction;
  db: FirebaseFirestore.Firestore;
  company_code: string;
  collectionName: string;
  docId: string;
  docRef: FirebaseFirestore.DocumentReference;
  data: Record<string, any>;
  line: any[];
  currentIndex: number;
  approverUid: string;
  action: 'APPROVED' | 'REJECTED';
  comment?: string;
  actualApproverStr?: string;
  signatureDataUrl?: string;
  docRequester: string;
  posted: any[];
  notices: any[];
  safeUpdate: (ref: any, updates: Record<string, any>) => void;
}

/** result 가 있으면 그대로 반환, progress 면 단계가 끝나 다음 단계로 진행한다(병렬 단계면 진행률, 아니면 null) */
export type StepOutcome = { result: Record<string, any> } | { progress: any };

function pushRejected(ctx: StepCtx) {
  const { t, db, company_code, data, docId, collectionName, docRequester, approverUid, comment, notices } = ctx;
  updateCardClaim(t, db, company_code, data, 'REJECTED');
  notices.push(buildApprovalNotice('REJECTED', {
    docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid, reason: comment
  }));
}

export async function handleParallelStep(ctx: StepCtx): Promise<StepOutcome> {
  const { t, db, company_code, docRef, data, line, currentIndex, approverUid, action, comment, actualApproverStr, signatureDataUrl, safeUpdate } = ctx;
  const approver = await loadApproverInTx(t, db, company_code, approverUid);
  const isRepresentative = approver.role === 'master' || approver.rank === '대표';
  const author = actualApproverStr || approver.data.user_name || '결재자';

  const pRes = applyParallelAction({
    step: line[currentIndex], approverUid, action, comment, signatureDataUrl,
    actualApproverStr, isRepresentative, representativeName: approver.data.user_name || '대표'
  });
  line[currentIndex] = pRes.updatedStep;

  if (pRes.docRejected) {
    safeUpdate(docRef, {
      status: 'REJECTED', approval_line: line, pending_uids: [],
      comments: FieldValue.arrayUnion({
        author, text: comment || '반려합니다.', action: 'REJECTED', time: new Date().toISOString(),
        stepIndex: currentIndex, progress: pRes.progress,
      }),
      updated_at: FieldValue.serverTimestamp()
    });
    pushRejected(ctx);
    return { result: { success: true, status: 'REJECTED', stepDone: true, progress: pRes.progress } };
  }

  if (!pRes.stepDone) {
    safeUpdate(docRef, {
      approval_line: line, pending_uids: calculatePendingUids(line, currentIndex),
      comments: FieldValue.arrayUnion({
        author, text: comment || `합의 (${pRes.progress.approved}/${pRes.progress.total})`,
        action: 'APPROVED', time: new Date().toISOString(),
        stepIndex: currentIndex, progress: pRes.progress,
      }),
      updated_at: FieldValue.serverTimestamp()
    });
    return { result: { success: true, status: data.status, stepDone: false, progress: pRes.progress } };
  }
  return { progress: pRes.progress };
}

export async function handleSequentialStep(ctx: StepCtx): Promise<StepOutcome> {
  const { t, company_code, docRef, data, line, currentIndex, approverUid, action, comment, actualApproverStr, signatureDataUrl, docRequester, safeUpdate } = ctx;
  const authResult = await resolveApproverAuth(t, company_code, approverUid, (line[currentIndex] || {}).uid, data.pending_since, data.branch, docRequester);
  if (!authResult.isMyTurn) {
    line[currentIndex].status = 'SKIPPED';
    line[currentIndex].skip_reason = authResult.skipReason;
    line[currentIndex].actual_approver_name = actualApproverStr || `${authResult.approverName} (${authResult.skipReason || '직권/대리 결재'})`;
  } else {
    line[currentIndex].status = action;
    line[currentIndex].actual_approver_name = actualApproverStr || authResult.approverName;
  }
  if (action === 'APPROVED' && signatureDataUrl) line[currentIndex].stamp_url = signatureDataUrl;

  if (action === 'REJECTED') {
    safeUpdate(docRef, {
      status: 'REJECTED', approval_line: line, pending_uids: [],
      comments: FieldValue.arrayUnion({ author: actualApproverStr, text: comment || '반려합니다.', action: 'REJECTED', time: new Date().toISOString() }),
      updated_at: FieldValue.serverTimestamp()
    });
    pushRejected(ctx);
    return { result: { success: true, status: 'REJECTED' } };
  }
  return { progress: null };
}

/** 현재 단계가 끝난 뒤 — 마지막 단계면 최종 승인, 아니면 다음 단계로 넘긴다 */
export async function advanceAfterStep(ctx: StepCtx, parallelProgress: any) {
  const { t, db, company_code, collectionName, docId, docRef, data, line, currentIndex, approverUid, action, comment, actualApproverStr, docRequester, posted, notices, safeUpdate } = ctx;
  const nextIndex = currentIndex + 1;
  const progressPart = parallelProgress ? { progress: parallelProgress } : {};

  if (nextIndex >= line.length) {
    if (action === 'APPROVED' && collectionName === 'LeaveRequests' && data.leave_bucket) {
      await verifyLeaveBalanceInTransaction(t, db, company_code, data, docRequester, docId);
    }
    const finalDoc = { ...data, approval_line: line, current_step_index: nextIndex, status: 'APPROVED' };
    safeUpdate(docRef, {
      status: 'APPROVED', current_step_index: nextIndex, approval_line: line, pending_uids: [],
      comments: FieldValue.arrayUnion({ author: actualApproverStr, text: comment || '승인합니다.', action: 'APPROVED', time: new Date().toISOString() }),
      content_hash: computeApprovalContentHash(finalDoc), hashed_at: new Date().toISOString(), updated_at: FieldValue.serverTimestamp()
    });
    if (isExpenseDoc(data)) await postApprovedExpenseJournal(db, t, company_code, data, approverUid, docId, posted);
    updateCardClaim(t, db, company_code, data, 'APPROVED');
    notices.push(buildApprovalNotice('COMPLETED', { docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid }));
    return { success: true, status: 'APPROVED', stepDone: true, ...progressPart };
  }

  const nextStep = line[nextIndex];
  const nextPendingUids = calculatePendingUids(line, nextIndex);
  safeUpdate(docRef, {
    current_step_index: nextIndex, approver_name: nextStep.name || nextStep.approver_name || '차순위 결재자',
    pending_since: new Date().toISOString(), approval_line: line, pending_uids: nextPendingUids,
    comments: FieldValue.arrayUnion({ author: actualApproverStr, text: comment || '승인 (다음 단계 진행)', action: 'APPROVED', time: new Date().toISOString() }),
    updated_at: FieldValue.serverTimestamp()
  });
  notices.push(buildApprovalNotice('STEP_ADVANCE', { docId, collectionName, title: data.title, recipients: nextPendingUids, actorUid: approverUid }));
  return { success: true, status: data.status, stepDone: true, ...progressPart };
}
