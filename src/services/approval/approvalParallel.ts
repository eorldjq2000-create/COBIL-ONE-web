import { APPROVAL_POLICY } from '@/lib/approval/approvalPolicy';
import type { ParallelStep, ApprovalStepProgress } from '@/lib/approval/types';

export class ApprovalParallelError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApprovalParallelError';
    this.status = status;
    this.code = code;
  }
}

export function calculateProgress(step: ParallelStep): ApprovalStepProgress {
  const mode = step.mode || 'ALL';
  const total = step.approvers.length;
  const approved = step.approvers.filter((a) => a.status === 'APPROVED').length;
  const isComplete = mode === 'ANY' ? approved >= 1 : approved >= total;
  return { approved, total, mode, isComplete };
}

export interface ApplyParallelActionParams {
  step: ParallelStep;
  approverUid: string;
  action: 'APPROVED' | 'REJECTED' | 'RESERVE';
  comment?: string;
  signatureDataUrl?: string;
  actualApproverStr?: string;
  isRepresentative?: boolean;
  representativeName?: string;
}

export interface ApplyParallelActionResult {
  stepDone: boolean;
  docRejected: boolean;
  updatedStep: ParallelStep;
  progress: ApprovalStepProgress;
  isOverride?: boolean;
}

export function applyParallelAction(params: ApplyParallelActionParams): ApplyParallelActionResult {
  const {
    step, approverUid, action, comment, signatureDataUrl,
    actualApproverStr, isRepresentative = false, representativeName = '대표'
  } = params;

  if (action === 'RESERVE') {
    throw new ApprovalParallelError('합의 단계는 결재 예약을 지원하지 않습니다.', 400, 'PARALLEL_NOT_SUPPORTED');
  }

  const member = step.approvers.find((a) => a.uid === approverUid);

  if (member) {
    if (member.status !== 'PENDING') {
      throw new ApprovalParallelError('이미 처리한 합의자입니다.', 409, 'ALREADY_ACTED');
    }
  } else {
    if (!isRepresentative) {
      throw new ApprovalParallelError('현재 합의 단계의 결재권자가 아닙니다.', 403, 'NOT_YOUR_TURN');
    }
  }

  const now = new Date().toISOString();

  if (action === 'REJECTED') {
    if (member) {
      member.status = 'REJECTED';
      member.actedAt = now;
      member.comment = comment || '반려합니다.';
      if (signatureDataUrl) member.stamp_url = signatureDataUrl;
      if (actualApproverStr) member.actual_approver_name = actualApproverStr;
    } else {
      // REVIEW #15: 대표 직권 반려 기록 위치
      step.decision_kind = 'OVERRIDE_REJECT';
      step.decision_actor_uid = approverUid;
      step.decision_actor_name = actualApproverStr || representativeName;
      step.actedAt = now;
      step.comment = comment || '대표 직권 반려';
    }

    step.status = 'REJECTED';
    step.actedAt = now;
    const docRejected = APPROVAL_POLICY.REJECT_POLICY === 'IMMEDIATE_DOC_REJECT';

    return {
      stepDone: true,
      docRejected,
      updatedStep: step,
      progress: calculateProgress(step),
    };
  }

  // action === 'APPROVED'
  if (!member && isRepresentative) {
    if (APPROVAL_POLICY.EXECUTIVE_OVERRIDE_POLICY === 'COMPLETE_STEP') {
      // REVIEW #16 & 결정 3: 대표 직권 승인 -> 단계 전체 통과
      step.status = 'SKIPPED';
      step.skip_reason = '대표 직권승인';
      step.decision_kind = 'OVERRIDE_APPROVE';
      step.decision_actor_uid = approverUid;
      step.decision_actor_name = actualApproverStr || representativeName;
      step.actual_approver_name = actualApproverStr || representativeName;
      step.actedAt = now;

      step.approvers.forEach((a) => {
        if (a.status === 'PENDING') {
          a.status = 'SKIPPED';
          a.skip_reason = '대표 직권승인';
        }
      });

      return {
        stepDone: true,
        docRejected: false,
        updatedStep: step,
        progress: calculateProgress(step),
        isOverride: true,
      };
    }
  }

  // member !== undefined
  member!.status = 'APPROVED';
  member!.actedAt = now;
  member!.comment = comment || '승인합니다.';
  if (signatureDataUrl) member!.stamp_url = signatureDataUrl;
  if (actualApproverStr) member!.actual_approver_name = actualApproverStr;

  const mode = step.mode || 'ALL';
  let stepDone = false;

  if (mode === 'ANY') {
    stepDone = true;
    step.status = 'APPROVED';
    step.actedAt = now;

    // REVIEW #14: ANY 완료 후 남은 미처리자 SKIPPED_BY_ANY
    step.approvers.forEach((a) => {
      if (a.status === 'PENDING') {
        a.status = 'SKIPPED';
        a.skip_reason = 'SKIPPED_BY_ANY';
      }
    });
  } else {
    // mode === 'ALL'
    const allApproved = step.approvers.every((a) => a.status === 'APPROVED');
    if (allApproved) {
      stepDone = true;
      step.status = 'APPROVED';
      step.actedAt = now;
    }
  }

  return {
    stepDone,
    docRejected: false,
    updatedStep: step,
    progress: calculateProgress(step),
  };
}
