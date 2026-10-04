import { describe, it, expect } from 'vitest';
import { applyParallelAction } from './approvalParallel';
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

describe('결정 7B: 반려 1건이면 즉시 문서 반려 (ANY 포함)', () => {
  it('ALL mode: 합의자 1명이 REJECTED 시 docRejected === true 및 updatedStep.status === REJECTED', () => {
    const step = createMockParallelStep('ALL');
    const result = applyParallelAction({
      step,
      approverUid: 'u2',
      action: 'REJECTED',
      comment: '조건 불충족 반려',
    });

    expect(result.docRejected).toBe(true);
    expect(result.updatedStep.status).toBe('REJECTED');
  });

  it('ANY mode: 합의자 1명이 REJECTED 시 docRejected === true 및 updatedStep.status === REJECTED', () => {
    const step = createMockParallelStep('ANY');
    const result = applyParallelAction({
      step,
      approverUid: 'u1',
      action: 'REJECTED',
      comment: '조건 불충족 반려',
    });

    expect(result.docRejected).toBe(true);
    expect(result.updatedStep.status).toBe('REJECTED');
  });
});
