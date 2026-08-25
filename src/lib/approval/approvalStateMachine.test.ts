import { describe, it, expect } from 'vitest';

type ApprovalStatus = 'DRAFT' | 'PENDING_STEP_1' | 'PENDING_STEP_2' | 'APPROVED' | 'REJECTED';

interface ApprovalStep {
  step: number;
  approver_id: string;
  is_delegated?: boolean;
}

interface ApprovalDoc {
  doc_id: string;
  status: ApprovalStatus;
  current_step: number;
  steps: ApprovalStep[];
  rejection_reason?: string;
}

function processApprovalAction(
  doc: ApprovalDoc,
  action: 'APPROVE' | 'REJECT',
  actorId: string,
  reason?: string
): ApprovalDoc {
  const currentApprover = doc.steps.find((s) => s.step === doc.current_step);
  if (!currentApprover || (currentApprover.approver_id !== actorId && !currentApprover.is_delegated)) {
    throw new Error('결재 권한이 없습니다.');
  }

  if (action === 'REJECT') {
    return {
      ...doc,
      status: 'REJECTED',
      rejection_reason: reason || '사유 미기재',
    };
  }

  if (doc.current_step >= doc.steps.length) {
    return {
      ...doc,
      status: 'APPROVED',
    };
  }

  const nextStep = doc.current_step + 1;
  const nextStatus: ApprovalStatus = nextStep === 2 ? 'PENDING_STEP_2' : 'APPROVED';

  return {
    ...doc,
    current_step: nextStep,
    status: nextStatus,
  };
}

describe('Approval State Machine Core Tests', () => {
  const sampleDoc: ApprovalDoc = {
    doc_id: 'appr_01',
    status: 'PENDING_STEP_1',
    current_step: 1,
    steps: [
      { step: 1, approver_id: 'user_lead' },
      { step: 2, approver_id: 'user_director' },
    ],
  };

  it('1. 1차 결재자가 승인하면 2차 결재 대기 상태로 순차 전이된다', () => {
    const nextDoc = processApprovalAction(sampleDoc, 'APPROVE', 'user_lead');
    expect(nextDoc.status).toBe('PENDING_STEP_2');
    expect(nextDoc.current_step).toBe(2);
  });

  it('2. 최종(2차) 결재자가 승인하면 문서가 최종 APPROVED 상태로 확정된다', () => {
    const step2Doc: ApprovalDoc = {
      ...sampleDoc,
      status: 'PENDING_STEP_2',
      current_step: 2,
    };
    const finalDoc = processApprovalAction(step2Doc, 'APPROVE', 'user_director');
    expect(finalDoc.status).toBe('APPROVED');
  });

  it('3. 결재 라인 중간에 반려되면 문서 상태가 즉각 REJECTED로 바뀌고 사유가 저장된다', () => {
    const rejectedDoc = processApprovalAction(sampleDoc, 'REJECT', 'user_lead', '예산 초과로 인한 반려');
    expect(rejectedDoc.status).toBe('REJECTED');
    expect(rejectedDoc.rejection_reason).toBe('예산 초과로 인한 반려');
  });

  it('4. 결재 권한이 없는 비인가 사용자의 승인 시도는 거부된다', () => {
    expect(() => {
      processApprovalAction(sampleDoc, 'APPROVE', 'unauthorized_user');
    }).toThrow('결재 권한이 없습니다.');
  });

  it('5. 위임(Delegated) 결재자가 승인할 경우 정상적으로 결재가 처리된다', () => {
    const delegatedDoc: ApprovalDoc = {
      doc_id: 'appr_02',
      status: 'PENDING_STEP_1',
      current_step: 1,
      steps: [{ step: 1, approver_id: 'user_original', is_delegated: true }],
    };
    const nextDoc = processApprovalAction(delegatedDoc, 'APPROVE', 'user_delegate');
    expect(nextDoc.status).toBe('APPROVED');
  });
});
