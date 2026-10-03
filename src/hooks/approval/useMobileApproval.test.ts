import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  classifyApprovalDocs,
  processMobileApprovalAction,
  type MobileApprovalDoc,
} from './useMobileApproval';
import { toast } from 'sonner';

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

describe('classifyApprovalDocs', () => {
  it('순차 단계: 현재 차례인 결재자는 pending, 과거 승인한 결재자는 completed로 분류', () => {
    const docs: MobileApprovalDoc[] = [
      {
        id: 'doc-seq-pending',
        status: 'PENDING',
        current_step_index: 0,
        requester_uid: 'user-other',
        approval_line: [{ uid: 'user-me', status: 'PENDING' }],
      },
      {
        id: 'doc-seq-other',
        status: 'PENDING',
        current_step_index: 0,
        requester_uid: 'user-other',
        approval_line: [{ uid: 'user-someone-else', status: 'PENDING' }],
      },
      {
        id: 'doc-seq-done',
        status: 'IN_PROGRESS',
        current_step_index: 1,
        requester_uid: 'user-other',
        approval_line: [
          { uid: 'user-me', status: 'APPROVED' },
          { uid: 'user-final', status: 'PENDING' },
        ],
      },
    ];

    const result = classifyApprovalDocs(docs, 'user-me', '과장', 'staff');
    expect(result.pending.map((d) => d.id)).toEqual(['doc-seq-pending']);
    expect(result.completed.map((d) => d.id)).toEqual(['doc-seq-done']);
  });

  it('ALL 합의 단계: PENDING 합의자는 pending, 이미 승인한 합의자는 completed로 분류', () => {
    const docs: MobileApprovalDoc[] = [
      {
        id: 'doc-all-pending',
        status: 'PENDING',
        current_step_index: 0,
        requester_uid: 'user-other',
        approval_line: [
          {
            mode: 'ALL',
            status: 'PENDING',
            approvers: [
              { uid: 'user-me', status: 'PENDING' },
              { uid: 'user-colleague', status: 'PENDING' },
            ],
          },
        ],
      },
      {
        id: 'doc-all-i-approved',
        status: 'PENDING',
        current_step_index: 0,
        requester_uid: 'user-other',
        approval_line: [
          {
            mode: 'ALL',
            status: 'PENDING',
            approvers: [
              { uid: 'user-me', status: 'APPROVED' },
              { uid: 'user-colleague', status: 'PENDING' },
            ],
          },
        ],
      },
    ];

    const result = classifyApprovalDocs(docs, 'user-me', '과장', 'staff');
    expect(result.pending.map((d) => d.id)).toEqual(['doc-all-pending']);
    expect(result.completed.map((d) => d.id)).toEqual(['doc-all-i-approved']);
  });

  it('ANY 합의 단계: 타인에 의해 이미 승인 완료 시 completed로 분류', () => {
    const docs: MobileApprovalDoc[] = [
      {
        id: 'doc-any-pending',
        status: 'PENDING',
        current_step_index: 0,
        requester_uid: 'user-other',
        approval_line: [
          {
            mode: 'ANY',
            status: 'PENDING',
            approvers: [
              { uid: 'user-me', status: 'PENDING' },
              { uid: 'user-colleague', status: 'PENDING' },
            ],
          },
        ],
      },
      {
        id: 'doc-any-done-by-other',
        status: 'PENDING',
        current_step_index: 0,
        requester_uid: 'user-other',
        approval_line: [
          {
            mode: 'ANY',
            status: 'APPROVED',
            approvers: [
              { uid: 'user-colleague', status: 'APPROVED' },
              { uid: 'user-me', status: 'PENDING' },
            ],
          },
        ],
      },
    ];

    const result = classifyApprovalDocs(docs, 'user-me', '과장', 'staff');
    expect(result.pending.map((d) => d.id)).toEqual(['doc-any-pending']);
    expect(result.completed.map((d) => d.id)).toEqual(['doc-any-done-by-other']);
  });

  it('내가 기안한 문서는 my 탭으로 분류', () => {
    const docs: MobileApprovalDoc[] = [
      {
        id: 'doc-my-draft',
        status: 'PENDING',
        requester_uid: 'user-me',
        approval_line: [{ uid: 'user-boss', status: 'PENDING' }],
      },
    ];

    const result = classifyApprovalDocs(docs, 'user-me', '과장', 'staff');
    expect(result.my.map((d) => d.id)).toEqual(['doc-my-draft']);
    expect(result.pending).toHaveLength(0);
  });
});

describe('processMobileApprovalAction - 409 처리 및 액션', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('409 STEP_ALREADY_PROCESSED 응답 시 토스트 안내와 콜백 실행 후 handled 반환', async () => {
    const doc: MobileApprovalDoc = {
      id: 'doc-conflict',
      status: 'PENDING',
      current_step_index: 1,
      collection: 'Approvals',
    };

    global.fetch = vi.fn().mockResolvedValue({
      status: 409,
      ok: false,
      json: () => Promise.resolve({ code: 'STEP_ALREADY_PROCESSED' }),
    });

    const onAlreadyProcessed = vi.fn();
    const result = await processMobileApprovalAction(doc, 'APPROVED', {
      comment: '승인합니다',
      token: 'tok-123',
      onAlreadyProcessed,
    });

    expect(result).toEqual({ success: false, alreadyHandled: true });
    expect(toast.error).toHaveBeenCalledWith('이미 처리된 결재 문서입니다.');
    expect(onAlreadyProcessed).toHaveBeenCalledTimes(1);
  });

  it('성공 200 시 success: true와 stepDone 반환', async () => {
    const doc: MobileApprovalDoc = {
      id: 'doc-ok',
      status: 'PENDING',
      current_step_index: 0,
      collection: 'Approvals',
    };

    global.fetch = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ success: true, stepDone: false }),
    });

    const result = await processMobileApprovalAction(doc, 'APPROVED', {
      comment: '합의 승인',
    });

    expect(result).toEqual({ success: true, stepDone: false });
  });
});
