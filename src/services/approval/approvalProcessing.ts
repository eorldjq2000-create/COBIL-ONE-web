import { mergeParticipantUids } from './participantUids';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { notifyBudgetCrossing } from '@/services/budget/expenseBudgetGate';
import { ApprovalPolicyConfig, DEFAULT_APPROVAL_POLICY } from '@/types/approvalPolicy';
import { assertExpectedStepIndex } from './expenseDoc';
import { isParallelStep } from '@/lib/approval/lineHelpers';
import { sendApprovalNotices } from './approvalNotify';
import { processWorkflowDocInTransaction } from './approvalProcessingWorkflow';
import { APPROVAL_POLICY } from '@/lib/approval/approvalPolicy';
import { emitWebhook } from '@/lib/webhooks/emitWebhook';
import { ALREADY_COMPLETED_RESULT, findApprovedAnyStep, isSignatureRequired } from './approvalProcessingHelpers';
import { processSimpleApprovalInTx } from './approvalProcessingSimple';
import { advanceAfterStep, handleParallelStep, handleSequentialStep, StepCtx } from './approvalProcessingSteps';

export const ALLOWED_APPROVAL_COLLECTIONS = ['Approvals', 'LeaveRequests', 'Workflow_Docs'] as const;
export type AllowedApprovalCollection = typeof ALLOWED_APPROVAL_COLLECTIONS[number];

export async function processApprovalRequest(
  company_code: string,
  collectionName: string,
  docId: string,
  approverUid: string,
  action: 'APPROVED' | 'REJECTED' | 'RESERVE',
  comment?: string,
  isProxy?: boolean,
  actualApproverStr?: string,
  signatureDataUrl?: string,
  expected_step_index?: number | null
) {
  if (!ALLOWED_APPROVAL_COLLECTIONS.includes(collectionName as AllowedApprovalCollection)) {
    const err: any = new Error('허용되지 않은 결재 대상 컬렉션입니다.');
    err.status = 400;
    throw err;
  }

  if (signatureDataUrl) {
    const byteLen = Buffer.byteLength(signatureDataUrl, 'utf8');
    if (byteLen > APPROVAL_POLICY.MAX_SIGNATURE_DATA_URL_BYTES) {
      const err: any = new Error('서명 데이터 크기가 제한(200KB)을 초과했습니다.');
      err.status = 400;
      err.code = 'SIGNATURE_TOO_LARGE';
      throw err;
    }
  }

  const db = getAdminDb();
  const targetCol = collectionName;
  const docRef = db.collection('Companies').doc(company_code).collection(targetCol).doc(docId);

  let posted: any[] = [];
  const notices: any[] = [];

  const result = await db.runTransaction(async (t) => {
    posted = [];
    notices.length = 0;
    const docSnap = await t.get(docRef);
    if (!docSnap.exists) throw new Error('결재 문서를 찾을 수 없습니다.');

    const data = docSnap.data()!;
    const line = Array.isArray(data.approval_line) ? [...data.approval_line] : [];
    const safeUpdate = (ref: any, updates: Record<string, any>) => {
      // BR-C3: 결재선이 바뀌면 참여자 목록을 누적(감소 없음) — 결재 문서(Approvals)만
      if (targetCol === 'Approvals' && Array.isArray(updates.approval_line)) {
        updates = { ...updates, participant_uids: mergeParticipantUids(data.participant_uids, { ...data, approval_line: updates.approval_line }) };
      }
      if (Buffer.byteLength(JSON.stringify({ ...data, ...updates }), 'utf8') > APPROVAL_POLICY.MAX_DOCUMENT_ESTIMATED_BYTES) {
        throw Object.assign(new Error('문서 전체 크기가 제한(900KB)을 초과했습니다.'), { status: 400, code: 'DOCUMENT_TOO_LARGE' });
      }
      t.update(ref, updates);
    };

    const currentIndex = typeof data.current_step_index === 'number'
      ? data.current_step_index
      : (typeof data.current_step_order === 'number' ? data.current_step_order - 1 : 0);

    // REVIEW #18 & 2차: 종결 단락은 문서 status가 APPROVED이고 그 ANY 단계가 APPROVED일 때만
    if (action !== 'RESERVE' && data.status !== 'PENDING' && data.status !== 'IN_PROGRESS') {
      if (data.status === 'APPROVED' && action === 'APPROVED') {
        if (findApprovedAnyStep(line, approverUid)) return ALREADY_COMPLETED_RESULT;
      }
      const err: any = new Error('이미 처리 완료된 결재 문서입니다.');
      err.status = 400;
      throw err;
    }

    const currentStep = line[currentIndex] || {};
    const isCurrentStepMember = isParallelStep(currentStep)
      ? currentStep.approvers?.some((a: any) => a.uid === approverUid)
      : ((currentStep.uid || currentStep.approverUid) === approverUid);

    if (!isCurrentStepMember) {
      if (action === 'APPROVED' && findApprovedAnyStep(line.slice(0, currentIndex), approverUid)) return ALREADY_COMPLETED_RESULT;
    }

    assertExpectedStepIndex(currentIndex, expected_step_index);

    const docRequester = data.requester_uid || data.uid;
    if (docRequester && approverUid === docRequester) {
      const err: any = new Error('기안자 본인은 결재를 승인할 수 없습니다.');
      err.status = 403;
      throw err;
    }

    const policySnap = await t.get(db.collection('Companies').doc(company_code).collection('Settings').doc('approval_policy'));
    const policy: ApprovalPolicyConfig = policySnap.exists
      ? { ...DEFAULT_APPROVAL_POLICY, ...(policySnap.data() as ApprovalPolicyConfig) } : DEFAULT_APPROVAL_POLICY;

    if (action === 'REJECTED' && (APPROVAL_POLICY.REQUIRE_COMMENT_ON_REJECT || policy.requireCommentOnReject) && !comment?.trim()) {
      const err: any = new Error('반려 시 의견 작성이 필수입니다.');
      err.status = 400;
      throw err;
    }

    const docType = data.doc_type || data.type || '';
    const docAmount = Number(data.amount || data.total_amount || 0);

    if (action === 'APPROVED' && isSignatureRequired(policy, docType, docAmount) && !signatureDataUrl) {
      throw new Error('이 결재 문서는 회사 정책상 자필 서명이 필수입니다. 서명 후 다시 시도해주세요.');
    }

    if (targetCol === 'Workflow_Docs') {
      return processWorkflowDocInTransaction({
        t, company_code, docRef, data, approverUid, action,
        comment, actualApproverStr, signatureDataUrl, docRequester
      });
    }

    if (action === 'RESERVE') {
      const myStepIdx = line.findIndex((s: any, idx: number) => idx > currentIndex && (s.uid === approverUid || s.approverUid === approverUid));
      if (myStepIdx === -1) throw Object.assign(new Error('결재 예약 대상이 아닙니다.'), { status: 400 });
      if (isParallelStep(line[myStepIdx])) {
        throw Object.assign(new Error('합의 단계는 결재 예약을 지원하지 않습니다.'), { status: 400, code: 'PARALLEL_NOT_SUPPORTED' });
      }
      line[myStepIdx].is_auto_approved = true;
      safeUpdate(docRef, { approval_line: line, updated_at: FieldValue.serverTimestamp() });
      return { success: true };
    }

    if (line.length === 0) {
      return processSimpleApprovalInTx({
        t, db, company_code, collectionName, docId, docRef, data, approverUid, action,
        comment, actualApproverStr, docRequester, posted, notices,
      });
    }

    const ctx: StepCtx = {
      t, db, company_code, collectionName, docId, docRef, data, line, currentIndex, approverUid, action,
      comment, actualApproverStr, signatureDataUrl, docRequester, posted, notices, safeUpdate,
    };
    const outcome = isParallelStep(currentStep) ? await handleParallelStep(ctx) : await handleSequentialStep(ctx);
    if ('result' in outcome) return outcome.result;
    return advanceAfterStep(ctx, outcome.progress);
  });

  for (const p of posted) {
    await notifyBudgetCrossing({
      db, company_code, department_id: p.department_id, account_code: p.account_code, date: p.date, amount: p.amount,
    }).catch(err => console.warn('[approvalProcessing] notify error:', err));
  }

  if (notices.length > 0) {
    await sendApprovalNotices(db, company_code, notices).catch(err => console.warn('[approvalProcessing] notices error:', err));
  }

  const resStatus = (result as any)?.status;
  if (notices.some((n: any) => n.event === 'COMPLETED') || (targetCol === 'Workflow_Docs' && resStatus === 'COMPLETED')) {
    emitWebhook(company_code, 'approval.completed', `${targetCol}/${docId}`, {
      object: 'approval',
      id: docId,
      collection: targetCol,
      status: resStatus ?? 'APPROVED',
    });
  }

  return result;
}
