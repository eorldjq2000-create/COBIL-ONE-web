import { describe, it, expect } from 'vitest';
import { applyParallelAction, ApprovalParallelError } from './approvalParallel';
import type { ParallelStep } from '@/lib/approval/types';

function createMockParallelStep(mode: 'ALL' | 'ANY' = 'ALL'): ParallelStep {
  return {
    uid: 'u1',
    name: '김합의 외 2명',
    rank: '합의',
    status: 'PENDING',
    mode,
    approvers: [
      { uid: 'u1', name: '김합의', rank: '과장', status: 'PENDING' },
      { uid: 'u2', name: '이합의', rank: '차장', status: 'PENDING' },
      { uid: 'u3', name: '박합의', rank: '부장', status: 'PENDING' },
    ],
  };
}

describe('approvalParallel service (AP-1)', () => {
  it('ALL mode: partial approval leaves step pending and stepDone false', () => {
    const step = createMockParallelStep('ALL');
    const result = applyParallelAction({
      step,
      approverUid: 'u1',
      action: 'APPROVED',
      comment: '동의합니다.',
    });

    expect(result.stepDone).toBe(false);
    expect(result.docRejected).toBe(false);
    expect(result.updatedStep.status).toBe('PENDING');
    expect(result.updatedStep.approvers[0].status).toBe('APPROVED');
    expect(result.progress).toEqual({ approved: 1, total: 3, mode: 'ALL', isComplete: false });
  });

  it('ALL mode: all approvers approve sets stepDone true and step APPROVED', () => {
    const step = createMockParallelStep('ALL');
    applyParallelAction({ step, approverUid: 'u1', action: 'APPROVED' });
    applyParallelAction({ step, approverUid: 'u2', action: 'APPROVED' });
    const finalResult = applyParallelAction({ step, approverUid: 'u3', action: 'APPROVED' });

    expect(finalResult.stepDone).toBe(true);
    expect(finalResult.docRejected).toBe(false);
    expect(finalResult.updatedStep.status).toBe('APPROVED');
    expect(finalResult.progress).toEqual({ approved: 3, total: 3, mode: 'ALL', isComplete: true });
  });

  it('ANY mode: first approver completes step and remaining approvers are SKIPPED_BY_ANY (REVIEW #14)', () => {
    const step = createMockParallelStep('ANY');
    const result = applyParallelAction({
      step,
      approverUid: 'u2',
      action: 'APPROVED',
      comment: '확인완료',
    });

    expect(result.stepDone).toBe(true);
    expect(result.docRejected).toBe(false);
    expect(result.updatedStep.status).toBe('APPROVED');
    expect(result.updatedStep.approvers[1].status).toBe('APPROVED');
    expect(result.updatedStep.approvers[0].status).toBe('SKIPPED');
    expect(result.updatedStep.approvers[0].skip_reason).toBe('SKIPPED_BY_ANY');
    expect(result.updatedStep.approvers[2].status).toBe('SKIPPED');
    expect(result.updatedStep.approvers[2].skip_reason).toBe('SKIPPED_BY_ANY');
  });

  it('1 member reject immediately rejects document and step (REVIEW #16)', () => {
    const step = createMockParallelStep('ALL');
    const result = applyParallelAction({
      step,
      approverUid: 'u2',
      action: 'REJECTED',
      comment: '조건 미달',
    });

    expect(result.stepDone).toBe(true);
    expect(result.docRejected).toBe(true);
    expect(result.updatedStep.status).toBe('REJECTED');
    expect(result.updatedStep.approvers[1].status).toBe('REJECTED');
  });

  it('representative override approve completes step with SKIPPED and records skip_reason', () => {
    const step = createMockParallelStep('ALL');
    const result = applyParallelAction({
      step,
      approverUid: 'ceo_1',
      action: 'APPROVED',
      isRepresentative: true,
      representativeName: '최대표',
    });

    expect(result.stepDone).toBe(true);
    expect(result.isOverride).toBe(true);
    expect(result.updatedStep.status).toBe('SKIPPED');
    expect(result.updatedStep.skip_reason).toBe('대표 직권승인');
    expect(result.updatedStep.approvers.every((a) => a.status === 'SKIPPED')).toBe(true);
  });

  it('representative override reject records decision_kind and decision_actor_uid (REVIEW #15)', () => {
    const step = createMockParallelStep('ALL');
    const result = applyParallelAction({
      step,
      approverUid: 'ceo_1',
      action: 'REJECTED',
      comment: '예산 초과로 직권 반려',
      isRepresentative: true,
      representativeName: '최대표',
    });

    expect(result.stepDone).toBe(true);
    expect(result.docRejected).toBe(true);
    expect(result.updatedStep.decision_kind).toBe('OVERRIDE_REJECT');
    expect(result.updatedStep.decision_actor_uid).toBe('ceo_1');
    expect(result.updatedStep.decision_actor_name).toBe('최대표');
  });

  it('throws 409 ALREADY_ACTED on duplicate action by same member', () => {
    const step = createMockParallelStep('ALL');
    applyParallelAction({ step, approverUid: 'u1', action: 'APPROVED' });

    expect(() =>
      applyParallelAction({ step, approverUid: 'u1', action: 'APPROVED' })
    ).toThrowError(ApprovalParallelError);

    try {
      applyParallelAction({ step, approverUid: 'u1', action: 'APPROVED' });
    } catch (err: unknown) {
      const e = err as ApprovalParallelError;
      expect(e.status).toBe(409);
      expect(e.code).toBe('ALREADY_ACTED');
    }
  });

  it('throws 403 NOT_YOUR_TURN if user is not in approvers and not representative', () => {
    const step = createMockParallelStep('ALL');
    expect(() =>
      applyParallelAction({ step, approverUid: 'random_user', action: 'APPROVED', isRepresentative: false })
    ).toThrowError(ApprovalParallelError);

    try {
      applyParallelAction({ step, approverUid: 'random_user', action: 'APPROVED', isRepresentative: false });
    } catch (err: unknown) {
      const e = err as ApprovalParallelError;
      expect(e.status).toBe(403);
      expect(e.code).toBe('NOT_YOUR_TURN');
    }
  });

  it('throws 400 PARALLEL_NOT_SUPPORTED on RESERVE action', () => {
    const step = createMockParallelStep('ALL');
    expect(() =>
      applyParallelAction({ step, approverUid: 'u1', action: 'RESERVE' })
    ).toThrowError(ApprovalParallelError);

    try {
      applyParallelAction({ step, approverUid: 'u1', action: 'RESERVE' });
    } catch (err: unknown) {
      const e = err as ApprovalParallelError;
      expect(e.status).toBe(400);
      expect(e.code).toBe('PARALLEL_NOT_SUPPORTED');
    }
  });
});
