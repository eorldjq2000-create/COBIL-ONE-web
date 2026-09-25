import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  resolveApproverAuth: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), arrayUnion: vi.fn((val) => val) },
}));
vi.mock('./approvalAuth', () => ({ resolveApproverAuth: mocks.resolveApproverAuth }));

import { processApprovalRequest } from './approvalProcessing';

describe('services/approval/approvalProcessing', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  const sampleDoc = {
    status: 'PENDING', amount: 15000000, current_step_index: 0,
    approval_line: [{ uid: 'user-1', status: 'PENDING', name: 'Approver' }],
  };
  const thresholdPolicy = { signPolicyMode: 'AMOUNT_THRESHOLD', thresholdAmount: 10000000 };

  const setupBasicMocks = (docData: any, policyData: any = null, userData: any = null) => {
    let hasWritten = false;
    const mockTransaction = {
      get: vi.fn().mockImplementation((ref: any) => {
        if (hasWritten) {
          throw new Error('Firestore Transactions require all reads to be executed before any writes.');
        }
        if (ref.docId === 'approval_policy') return Promise.resolve({ exists: !!policyData, data: () => policyData });
        if (ref._type === 'Users') {
          return Promise.resolve({
            exists: userData?.exists !== false,
            data: () => userData || { company_code: 'COMP-A', is_approved: true, rank: '사원', role: 'STAFF' },
          });
        }
        return Promise.resolve({ exists: true, data: () => docData });
      }),
      update: vi.fn().mockImplementation(() => {
        hasWritten = true;
      }),
    };
    const createDocMock = (colName: string, docId: string): any => ({
      _type: colName, docId,
      collection: vi.fn((subCol: string) => ({ doc: vi.fn((subDocId: string) => createDocMock(subCol, subDocId)) })),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({ doc: vi.fn((docId: string) => createDocMock(colName, docId)) })),
      runTransaction: vi.fn((cb: any) => cb(mockTransaction)),
    });
    mocks.resolveApproverAuth.mockResolvedValue({ isMyTurn: true, approverName: 'Test Approver', skipReason: '' });
    return mockTransaction;
  };

  it('throws error when signature is required by AMOUNT_THRESHOLD and signatureDataUrl is missing', async () => {
    setupBasicMocks(sampleDoc, thresholdPolicy);
    await expect(
      processApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'user-1', 'APPROVED', 'Approval comment', false, 'Test Approver', '')
    ).rejects.toThrow('이 결재 문서는 회사 정책상 자필 서명이 필수입니다. 서명 후 다시 시도해주세요.');
  });

  it('allows approval when AMOUNT_THRESHOLD signature is required and signatureDataUrl is provided', async () => {
    const mockTransaction = setupBasicMocks(sampleDoc, thresholdPolicy);
    const result = await processApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'user-1', 'APPROVED', 'Approval comment', false, 'Test Approver', 'data:image/png;base64,sample');
    expect(result.success).toBe(true);
    expect(mockTransaction.update).toHaveBeenCalled();
  });

  it('allows approval without signature when signPolicyMode is FLEXIBLE', async () => {
    const mockTransaction = setupBasicMocks(sampleDoc, { signPolicyMode: 'FLEXIBLE', thresholdAmount: 10000000 });
    const result = await processApprovalRequest('COMP-A', 'Approvals', 'doc-1', 'user-1', 'APPROVED', 'Approval comment', false, 'Test Approver');
    expect(result.success).toBe(true);
    expect(mockTransaction.update).toHaveBeenCalled();
  });

  it('rejects collectionName Expenses with 400', async () => {
    setupBasicMocks({});
    await expect(processApprovalRequest('COMP-A', 'Expenses', 'd1', 'u1', 'APPROVED')).rejects.toThrow('허용되지 않은 결재 대상 컬렉션');
  });

  it('rejects simple approval when approver is requester with 403', async () => {
    setupBasicMocks({ status: 'PENDING', requester_uid: 'u1', approval_line: [] });
    await expect(processApprovalRequest('COMP-A', 'Approvals', 'd1', 'u1', 'APPROVED')).rejects.toThrow('기안자 본인은 결재를 승인할 수 없습니다');
  });

  it('rejects simple approval when approver is staff with 403', async () => {
    setupBasicMocks({ status: 'PENDING', requester_uid: 'req1', approval_line: [] }, null, { company_code: 'COMP-A', is_approved: true, rank: '사원', role: 'STAFF' });
    await expect(processApprovalRequest('COMP-A', 'Approvals', 'd1', 'staff1', 'APPROVED')).rejects.toThrow('단순 결재는 대표(master) 또는 직급 가중치 이사 이상만');
  });

  it('allows simple approval when approver is CEO with 200', async () => {
    const mockTx = setupBasicMocks({ status: 'PENDING', requester_uid: 'req1', approval_line: [] }, null, { company_code: 'COMP-A', is_approved: true, rank: '대표', role: 'master', user_name: 'CEO' });
    const res = await processApprovalRequest('COMP-A', 'Approvals', 'd1', 'ceo1', 'APPROVED');
    expect(res.success).toBe(true);
    expect(mockTx.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'APPROVED' }));
  });

  it('동시 승인 두 건 시나리오: 트랜잭션 내 잔여 검증으로 두 번째 승인은 409 및 쓰기 0회 (쓰기 뒤 get 시 throw 검증)', async () => {
    // 1년차 직원(15일 = 120시간 부여)
    const empUser = { company_code: 'COMP-A', join_date: '2025-01-01', work_type: '근무자', is_approved: true };
    const ceoUser = { company_code: 'COMP-A', rank: '대표', role: 'master', is_approved: true, user_name: '대표님' };
    const hrPolicy = { leave_policy: { mode: 'HIRE_DATE' } };

    // 80시간(10일)씩 신청된 두 문서 (합계 160시간 > 총 잔여 120시간)
    const leaveRequestsMap: Record<string, any> = {
      'leave-doc-1': {
        id: 'leave-doc-1',
        status: 'PENDING', requester_uid: 'user-emp', uid: 'user-emp', leave_bucket: 'ANNUAL',
        leave_hours: 80, type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-14', approval_line: [],
      },
      'leave-doc-2': {
        id: 'leave-doc-2',
        status: 'PENDING', requester_uid: 'user-emp', uid: 'user-emp', leave_bucket: 'ANNUAL',
        leave_hours: 80, type: 'ANNUAL_DAY', start_date: '2026-10-15', end_date: '2026-10-28', approval_line: [],
      },
    };

    const runWithTx = (txDocId: string, runCallback: (tx: any) => Promise<any>) => {
      let hasWritten = false;
      const tx = {
        get: vi.fn().mockImplementation((refOrQuery: any) => {
          if (hasWritten) {
            throw new Error('Firestore Transactions require all reads to be executed before any writes.');
          }
          if (refOrQuery._type === 'doc') {
            if (refOrQuery.path === 'Users/user-emp') return Promise.resolve({ exists: true, data: () => empUser });
            if (refOrQuery.path === 'Users/ceo-uid') return Promise.resolve({ exists: true, data: () => ceoUser });
            if (refOrQuery.path === 'Companies/COMP-A/Settings/approval_policy') return Promise.resolve({ exists: false, data: () => null });
            if (refOrQuery.path === 'Companies/COMP-A/Settings/HR') return Promise.resolve({ exists: true, data: () => hrPolicy });
            if (refOrQuery.path.startsWith('Companies/COMP-A/LeaveRequests/')) {
              const dId = refOrQuery.path.split('/').pop()!;
              return Promise.resolve({ exists: true, data: () => leaveRequestsMap[dId] });
            }
          }
          if (refOrQuery._type === 'query') {
            if (refOrQuery.path === 'Companies/COMP-A/LeaveRequests') {
              const docs = Object.values(leaveRequestsMap).map((d) => ({ id: d.id, data: () => d }));
              return Promise.resolve({
                docs,
                forEach: (cb: any) => docs.forEach(cb),
              });
            }
            if (refOrQuery.path === 'Companies/COMP-A/LeaveAdjustments') {
              return Promise.resolve({ docs: [], forEach: vi.fn() });
            }
          }
          return Promise.resolve({ exists: false, data: () => null });
        }),
        update: vi.fn().mockImplementation((ref: any, updates: any) => {
          hasWritten = true;
          const dId = ref.path.split('/').pop()!;
          if (leaveRequestsMap[dId]) {
            leaveRequestsMap[dId] = { ...leaveRequestsMap[dId], ...updates };
          }
        }),
      };
      return runCallback(tx);
    };

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => ({
        doc: (docId: string) => {
          if (col === 'Users') return { _type: 'doc', path: `Users/${docId}` };
          if (col === 'Companies') {
            return {
              collection: (subCol: string) => ({
                doc: (subDocId: string) => ({ _type: 'doc', path: `Companies/${docId}/${subCol}/${subDocId}` }),
                where: () => ({ _type: 'query', path: `Companies/${docId}/${subCol}` }),
              }),
            };
          }
          return { _type: 'doc', path: `${col}/${docId}` };
        },
      }),
      runTransaction: vi.fn((cb: any) => runWithTx('dummy', cb)),
    });

    // 1. 첫 번째 신청 건 승인 시도 (80시간 <= 잔여 120시간) -> 승인 성공 (200)
    const res1 = await processApprovalRequest('COMP-A', 'LeaveRequests', 'leave-doc-1', 'ceo-uid', 'APPROVED');
    expect(res1.success).toBe(true);
    expect(leaveRequestsMap['leave-doc-1'].status).toBe('APPROVED');

    // 2. 두 번째 신청 건 승인 시도 (첫 번째 80시간 차감되어 잔여 40시간 < 80시간) -> 409 에러 및 상태 유지(PENDING)
    try {
      await processApprovalRequest('COMP-A', 'LeaveRequests', 'leave-doc-2', 'ceo-uid', 'APPROVED');
      expect.fail('Should have thrown 409 due to insufficient remaining balance');
    } catch (err: any) {
      expect(err.status).toBe(409);
      expect(err.message).toContain('잔여 부족으로 승인할 수 없습니다');
      // 두 번째 문서는 수정되지 않고 PENDING 상태 유지 (쓰기 0회)
      expect(leaveRequestsMap['leave-doc-2'].status).toBe('PENDING');
    }
  });
});
