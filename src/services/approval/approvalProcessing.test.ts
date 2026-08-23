import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  resolveApproverAuth: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), arrayUnion: vi.fn((val) => val) },
}));

vi.mock('./approvalAuth', () => ({
  resolveApproverAuth: mocks.resolveApproverAuth,
}));

import { processApprovalRequest } from './approvalProcessing';

describe('services/approval/approvalProcessing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupMocks = (docData: any, policyData: any = null) => {
    const mockTransaction = {
      get: vi.fn().mockImplementation((ref: any) => {
        if (ref.docId === 'approval_policy') {
          return Promise.resolve({
            exists: !!policyData,
            data: () => policyData,
          });
        }
        return Promise.resolve({
          exists: true,
          data: () => docData,
        });
      }),
      update: vi.fn(),
    };

    const runTransactionMock = vi.fn((cb: any) => cb(mockTransaction));

    const createDocMock = (colName: string, docId: string): any => {
      return {
        _type: colName,
        docId,
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((subDocId: string) => createDocMock(subCol, subDocId)),
        })),
      };
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => createDocMock(colName, docId)),
      })),
      runTransaction: runTransactionMock,
    });

    mocks.resolveApproverAuth.mockResolvedValue({
      isMyTurn: true,
      approverName: 'Test Approver',
      skipReason: '',
    });

    return mockTransaction;
  };

  it('throws error when signature is required by AMOUNT_THRESHOLD and signatureDataUrl is missing', async () => {
    const docData = {
      status: 'PENDING',
      amount: 15000000,
      approval_line: [{ uid: 'user-1', status: 'PENDING', name: 'Approver' }],
      current_step_index: 0,
    };
    const policyData = {
      signPolicyMode: 'AMOUNT_THRESHOLD',
      thresholdAmount: 10000000,
    };

    setupMocks(docData, policyData);

    await expect(
      processApprovalRequest(
        'COMP-A',
        'Approvals',
        'doc-1',
        'user-1',
        'APPROVED',
        'Approval comment',
        false,
        'Test Approver',
        ''
      )
    ).rejects.toThrow('이 결재 문서는 회사 정책상 자필 서명이 필수입니다. 서명 후 다시 시도해주세요.');
  });

  it('allows approval when AMOUNT_THRESHOLD signature is required and signatureDataUrl is provided', async () => {
    const docData = {
      status: 'PENDING',
      amount: 15000000,
      approval_line: [{ uid: 'user-1', status: 'PENDING', name: 'Approver' }],
      current_step_index: 0,
    };
    const policyData = {
      signPolicyMode: 'AMOUNT_THRESHOLD',
      thresholdAmount: 10000000,
    };

    const mockTransaction = setupMocks(docData, policyData);

    const result = await processApprovalRequest(
      'COMP-A',
      'Approvals',
      'doc-1',
      'user-1',
      'APPROVED',
      'Approval comment',
      false,
      'Test Approver',
      'data:image/png;base64,sample'
    );

    expect(result.success).toBe(true);
    expect(mockTransaction.update).toHaveBeenCalled();
  });

  it('allows approval without signature when signPolicyMode is FLEXIBLE', async () => {
    const docData = {
      status: 'PENDING',
      amount: 15000000,
      approval_line: [{ uid: 'user-1', status: 'PENDING', name: 'Approver' }],
      current_step_index: 0,
    };
    const policyData = {
      signPolicyMode: 'FLEXIBLE',
      thresholdAmount: 10000000,
    };

    const mockTransaction = setupMocks(docData, policyData);

    const result = await processApprovalRequest(
      'COMP-A',
      'Approvals',
      'doc-1',
      'user-1',
      'APPROVED',
      'Approval comment',
      false,
      'Test Approver'
    );

    expect(result.success).toBe(true);
    expect(mockTransaction.update).toHaveBeenCalled();
  });
});
