import { RankWeight, type RankType } from '@/constants/rankWeight';
import type { ParallelStep, ApprovalStepProgress, ParallelApprover } from './types';

export function isParallelStep(step: unknown): step is ParallelStep {
  if (!step || typeof step !== 'object') return false;
  const approvers = (step as { approvers?: unknown }).approvers;
  return Array.isArray(approvers) && approvers.length >= 2;
}

export function stepUids(step: unknown): string[] {
  if (!step || typeof step !== 'object') return [];
  if (isParallelStep(step)) {
    const list = step.approvers.map((a: ParallelApprover) => a.uid).filter(Boolean);
    return Array.from(new Set(list));
  }
  const single = step as { uid?: string; approverUid?: string };
  const uid = single.uid || single.approverUid;
  return uid ? [uid] : [];
}

export function stepProgress(step: unknown): ApprovalStepProgress {
  if (!isParallelStep(step)) {
    const s = step as { status?: string };
    const isApproved = s?.status === 'APPROVED';
    return { approved: isApproved ? 1 : 0, total: 1, mode: 'ALL', isComplete: isApproved };
  }
  const mode = step.mode || 'ALL';
  const total = step.approvers.length;
  const approved = step.approvers.filter((a) => a.status === 'APPROVED').length;
  const isComplete = mode === 'ANY' ? approved >= 1 : approved >= total;
  return { approved, total, mode, isComplete };
}

export function isUserStepProcessed(step: unknown, userUid: string): boolean {
  if (!step || typeof step !== 'object' || !userUid) return false;
  if (isParallelStep(step)) {
    const member = step.approvers.find((a) => a.uid === userUid);
    if (!member) return false;
    if (member.status !== 'PENDING') return true;
    if (step.mode === 'ANY' && step.status === 'APPROVED') return true;
    return false;
  }
  const s = step as { uid?: string; approverUid?: string; status?: string };
  const stepUid = s.uid || s.approverUid;
  return stepUid === userUid && s.status !== 'PENDING';
}

export function canActOnCurrentStep(
  doc: unknown,
  userUid: string,
  userRank?: string,
  userRole?: string
): boolean {
  if (!doc || typeof doc !== 'object' || !userUid) return false;
  const d = doc as {
    status?: string;
    requester_uid?: string;
    uid?: string;
    approval_line?: unknown[];
    current_step_index?: number;
  };
  if (d.status !== 'PENDING' && d.status !== 'IN_PROGRESS') return false;
  const requester = d.requester_uid || d.uid;
  if (requester === userUid) return false;

  const line = Array.isArray(d.approval_line) ? d.approval_line : [];
  const rank = (userRank as RankType) || '사원';
  const weight = RankWeight[rank] ?? 10;
  const isDirectorOrAbove = userRole === 'master' || rank === '대표' || weight >= (RankWeight['이사'] || 90);

  if (line.length === 0) {
    return isDirectorOrAbove;
  }

  const idx = d.current_step_index ?? 0;
  const currentStep = line[idx];
  if (!currentStep) return false;

  if (isParallelStep(currentStep)) {
    const member = currentStep.approvers.find((a) => a.uid === userUid);
    if (member) return member.status === 'PENDING';
    return userRole === 'master' || rank === '대표';
  }

  const s = currentStep as { uid?: string; approverUid?: string; status?: string };
  const stepUid = s.uid || s.approverUid;
  if (stepUid === userUid) return s.status === 'PENDING';
  return isDirectorOrAbove;
}

export function canWithdrawDoc(doc: unknown, userUid: string): boolean {
  if (!doc || typeof doc !== 'object' || !userUid) return false;
  const d = doc as {
    status?: string;
    requester_uid?: string;
    uid?: string;
    approval_line?: Array<{
      status?: string;
      approvers?: Array<{ status?: string }>;
    }>;
    current_step_index?: number;
    current_step_order?: number;
    _originalCollection?: string;
    collectionName?: string;
  };
  const requester = d.requester_uid || d.uid;
  if (!requester || requester !== userUid) return false;

  const isPendingOrProgress = d.status === 'PENDING' || d.status === 'IN_PROGRESS';
  if (!isPendingOrProgress) return false;

  const isWorkflow = d._originalCollection === 'Workflow_Docs' ||
    d.collectionName === 'Workflow_Docs' ||
    d.current_step_order !== undefined;
  const stepIdx = isWorkflow
    ? Number(d.current_step_order || 1) - 1
    : Number(d.current_step_index || 0);

  const line = Array.isArray(d.approval_line) ? d.approval_line : [];
  const hasActed = stepIdx > 0 || line.some((s) =>
    (Boolean(s?.status) && s.status !== 'PENDING') ||
    (Array.isArray(s?.approvers) && s.approvers.some((a) => Boolean(a?.status) && a.status !== 'PENDING'))
  );

  return !hasActed;
}

