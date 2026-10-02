import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  prepareLeaveRequest: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    arrayUnion: vi.fn((v) => v),
    increment: vi.fn((v) => v),
  },
}));
vi.mock('@/services/leave/prepareLeaveRequest', () => ({
  prepareLeaveRequest: mocks.prepareLeaveRequest,
}));

import { withdrawApprovalRequest, resubmitApprovalRequest } from './approvalWithdraw';

describe('services/approval/approvalWithdraw', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupMockTransaction = (docData: any) => {
    let hasWritten = false;
    const mockTransaction = {
      get: vi.fn().mockImplementation(() => {
        if (hasWritten) {
          throw new Error('Firestore Transactions require all reads to be executed before any writes.');
        }
        return Promise.resolve({ exists: true, data: () => ({ ...docData }) });
      }),
      update: vi.fn().mockImplementation(() => {
        hasWritten = true;
      }),
      set: vi.fn().mockImplementation(() => {
        hasWritten = true;
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({})),
          })),
        })),
      })),
      runTransaction: vi.fn((cb: any) => cb(mockTransaction)),
    });

    return mockTransaction;
  };

  it('기안자 회수 OK', async () => {
    const docData = {
      status: 'PENDING',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'PENDING' }],
      current_step_index: 0,
    };
    const t = setupMockTransaction(docData);

    const res = await withdrawApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'user-drafter');
    expect(res.success).toBe(true);
    expect(res.status).toBe('WITHDRAWN');
    expect(t.update).toHaveBeenCalledTimes(1);
    const updateArgs = t.update.mock.calls[0][1];
    expect(updateArgs.status).toBe('WITHDRAWN');
    expect(updateArgs.withdrawn_by).toBe('user-drafter');
  });

  it('다른 사람 회수 시 403 및 쓰기 0', async () => {
    const docData = {
      status: 'PENDING',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'PENDING' }],
      current_step_index: 0,
    };
    const t = setupMockTransaction(docData);

    await expect(
      withdrawApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'other-user')
    ).rejects.toThrow('기안자 본인만 결재를 회수할 수 있습니다.');

    expect(t.update).toHaveBeenCalledTimes(0);
    expect(t.set).toHaveBeenCalledTimes(0);
  });

  it('1단계 승인 뒤 회수 시 409 및 쓰기 0', async () => {
    const docData = {
      status: 'IN_PROGRESS',
      requester_uid: 'user-drafter',
      approval_line: [
        { uid: 'appr-1', status: 'APPROVED' },
        { uid: 'appr-2', status: 'PENDING' },
      ],
      current_step_index: 1,
    };
    const t = setupMockTransaction(docData);

    await expect(
      withdrawApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'user-drafter')
    ).rejects.toThrow('이미 결재가 진행 중이거나 처리 완료되어 회수할 수 없습니다.');

    expect(t.update).toHaveBeenCalledTimes(0);
    expect(t.set).toHaveBeenCalledTimes(0);
  });

  it('반려 후 재상신 → PENDING 및 단계 초기화', async () => {
    const docData = {
      status: 'REJECTED',
      requester_uid: 'user-drafter',
      title: '기존 제목',
      content: '기존 내용',
      approval_line: [
        { uid: 'appr-1', status: 'REJECTED', stamp_url: 'http://stamp', comment: '반려' },
      ],
      current_step_index: 0,
    };
    const t = setupMockTransaction(docData);

    const res = await resubmitApprovalRequest(
      'COMP-A',
      'Approvals',
      'doc-1',
      'user-drafter',
      { title: '수정된 제목' },
      '보완 후 재상신'
    );

    expect(res.success).toBe(true);
    expect(res.status).toBe('PENDING');
    expect(t.update).toHaveBeenCalledTimes(1);
    const updateArgs = t.update.mock.calls[0][1];
    expect(updateArgs.status).toBe('PENDING');
    expect(updateArgs.current_step_index).toBe(0);
    expect(updateArgs.title).toBe('수정된 제목');
    expect(updateArgs.approval_line[0].status).toBe('PENDING');
    expect(updateArgs.approval_line[0].stamp_url).toBeUndefined();
  });

  it('허용 밖 필드 무시', async () => {
    const docData = {
      status: 'WITHDRAWN',
      requester_uid: 'user-drafter',
      title: '기존 제목',
      amount: 10000,
      approval_line: [{ uid: 'appr-1', status: 'PENDING' }],
    };
    const t = setupMockTransaction(docData);

    await resubmitApprovalRequest(
      'COMP-A',
      'Approvals',
      'doc-1',
      'user-drafter',
      {
        title: '새 제목',
        amount: 25000,
        evil_field: 'hacked',
        status: 'APPROVED',
        requester_uid: 'impostor',
      }
    );

    const updateArgs = t.update.mock.calls[0][1];
    expect(updateArgs.title).toBe('새 제목');
    expect(updateArgs.amount).toBe(25000);
    expect(updateArgs.status).toBe('PENDING');
    expect(updateArgs.evil_field).toBeUndefined();
    expect(updateArgs.requester_uid).toBeUndefined();
  });

  it('승인 완료 문서 재상신 409', async () => {
    const docData = {
      status: 'APPROVED',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED' }],
    };
    const t = setupMockTransaction(docData);

    await expect(
      resubmitApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'user-drafter', { title: '새 제목' })
    ).rejects.toThrow('승인 완료된 문서는 재상신할 수 없습니다.');

    expect(t.update).toHaveBeenCalledTimes(0);
  });
});
