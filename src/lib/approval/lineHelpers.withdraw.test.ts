import { describe, expect, it } from 'vitest';
import { canWithdrawDoc } from './lineHelpers';

describe('canWithdrawDoc - 결재 회수 가능 여부 판정 (서버 approvalWithdraw 규칙 동기화)', () => {
  const myUid = 'user-requester-1';
  const otherUid = 'user-approver-2';

  it('1. 기안자 본인 + PENDING 문서 (처리 이력 없음) -> 회수 가능 (true)', () => {
    const doc = {
      id: 'doc-pending-1',
      status: 'PENDING',
      requester_uid: myUid,
      current_step_index: 0,
      approval_line: [
        { uid: otherUid, status: 'PENDING' },
        { uid: 'user-approver-3', status: 'PENDING' },
      ],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(true);
  });

  it('2. 기안자 본인 + IN_PROGRESS 문서 (단계 0, 결재선 PENDING) -> 회수 가능 (true)', () => {
    const doc = {
      id: 'doc-progress-1',
      status: 'IN_PROGRESS',
      requester_uid: myUid,
      current_step_index: 0,
      approval_line: [
        { uid: otherUid, status: 'PENDING' },
      ],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(true);
  });

  it('3. 타인 (기안자 본인이 아님) -> 회수 불가 (false)', () => {
    const doc = {
      id: 'doc-other-1',
      status: 'PENDING',
      requester_uid: 'user-another-person',
      current_step_index: 0,
      approval_line: [{ uid: myUid, status: 'PENDING' }],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(false);
  });

  it('4. 이미 최종 승인 완료된 문서 (status: APPROVED) -> 회수 불가 (false)', () => {
    const doc = {
      id: 'doc-approved-1',
      status: 'APPROVED',
      requester_uid: myUid,
      current_step_index: 1,
      approval_line: [{ uid: otherUid, status: 'APPROVED' }],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(false);
  });

  it('5. 이미 반려된 문서 (status: REJECTED) -> 회수 불가 (false)', () => {
    const doc = {
      id: 'doc-rejected-1',
      status: 'REJECTED',
      requester_uid: myUid,
      current_step_index: 0,
      approval_line: [{ uid: otherUid, status: 'REJECTED' }],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(false);
  });

  it('6. 첫 단계가 이미 처리됨 (current_step_index > 0 또는 step.status !== PENDING) -> 회수 불가 (false)', () => {
    const docWithIndex = {
      id: 'doc-step-advanced',
      status: 'IN_PROGRESS',
      requester_uid: myUid,
      current_step_index: 1,
      approval_line: [
        { uid: otherUid, status: 'APPROVED' },
        { uid: 'user-approver-3', status: 'PENDING' },
      ],
    };
    expect(canWithdrawDoc(docWithIndex, myUid)).toBe(false);

    const docWithStepStatus = {
      id: 'doc-step-acted',
      status: 'PENDING',
      requester_uid: myUid,
      current_step_index: 0,
      approval_line: [
        { uid: otherUid, status: 'APPROVED' },
      ],
    };
    expect(canWithdrawDoc(docWithStepStatus, myUid)).toBe(false);
  });

  it('7. 병렬 합의 단계에서 합의자 1명이 이미 승인함 -> 회수 불가 (false)', () => {
    const doc = {
      id: 'doc-parallel-1',
      status: 'PENDING',
      requester_uid: myUid,
      current_step_index: 0,
      approval_line: [
        {
          mode: 'ALL',
          status: 'PENDING',
          approvers: [
            { uid: otherUid, status: 'APPROVED' },
            { uid: 'user-approver-3', status: 'PENDING' },
          ],
        },
      ],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(false);
  });

  it('8. Workflow 문서에서 2단계 진행 중 (current_step_order: 2) -> 회수 불가 (false)', () => {
    const doc = {
      id: 'wf-step-2',
      status: 'IN_PROGRESS',
      requester_uid: myUid,
      _originalCollection: 'Workflow_Docs',
      current_step_order: 2,
      approval_line: [
        { uid: otherUid, status: 'PENDING' },
      ],
    };
    expect(canWithdrawDoc(doc, myUid)).toBe(false);

    // Workflow 문서 1단계는 회수 가능
    const docStep1 = {
      id: 'wf-step-1',
      status: 'PENDING',
      requester_uid: myUid,
      _originalCollection: 'Workflow_Docs',
      current_step_order: 1,
      approval_line: [
        { uid: otherUid, status: 'PENDING' },
      ],
    };
    expect(canWithdrawDoc(docStep1, myUid)).toBe(true);
  });
});
