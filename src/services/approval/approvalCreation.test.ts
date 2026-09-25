import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { createApprovalRequest } from './approvalCreation';

describe('services/approval/approvalCreation', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns existing document if idempotency_key is duplicate', async () => {
    const existingDoc = { id: 'appr-dup-1', data: () => ({}) };
    const queryMock = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: false, docs: [existingDoc] }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => queryMock) })) })),
    });

    const result = await createApprovalRequest('COMP-A', { idempotency_key: 'key-duplicate' }, 'user-1');
    expect(result.isDuplicate).toBe(true);
    expect(result.id).toBe('appr-dup-1');
  });

  it('creates a new approval request and automatically populates CEO when approval line is empty', async () => {
    const addMock = vi.fn().mockResolvedValue({ id: 'appr-new-777' });
    const queryMockEmpty = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
      add: addMock,
    };
    const ceoDoc = { id: 'ceo-uid', data: () => ({ user_name: 'CEO Boss', rank: '대표', role: 'master' }) };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((name: string) => {
        if (name === 'Users') {
          return { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ empty: false, docs: [ceoDoc] }) };
        }
        return { doc: vi.fn(() => ({ collection: vi.fn(() => queryMockEmpty) })) };
      }),
    });

    const result = await createApprovalRequest('COMP-A', { title: 'Budget Request', amount: 1000 }, 'req-1');
    expect(result.id).toBe('appr-new-777');
    expect(addMock).toHaveBeenCalledWith(expect.objectContaining({
      requester_uid: 'req-1',
      approval_line: expect.arrayContaining([expect.objectContaining({ uid: 'ceo-uid', status: 'PENDING' })]),
    }));
  });

  it('overwrites client-specified uid, status, pending_since with server-determined values', async () => {
    const addMock = vi.fn().mockResolvedValue({ id: 'appr-new-888' });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((name: string) => {
        if (name === 'Users') {
          return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A' }) }) })) };
        }
        return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ add: addMock })) })) };
      }),
    });

    const malicious = {
      title: 'Vacation', uid: 'victim', requester_uid: 'victim', status: 'APPROVED',
      pending_since: '2020-01-01T00:00:00.000Z', current_step_index: 99,
      approval_line: [{ approverUid: 'manager-1', status: 'PENDING' }],
    };

    const result = await createApprovalRequest('COMP-A', malicious, 'real-requester-uid');
    expect(result.id).toBe('appr-new-888');
    expect(addMock).toHaveBeenCalledWith(expect.objectContaining({
      uid: 'real-requester-uid',
      requester_uid: 'real-requester-uid',
      status: 'PENDING',
      current_step_index: 0,
      pending_since: expect.any(String),
    }));
    const savedData = addMock.mock.calls[0][0];
    expect(savedData.pending_since).not.toBe('2020-01-01T00:00:00.000Z');
  });

  it('rejects creation when requester is included in the approval line with 400', async () => {
    const payload = { title: 'Self-approval', approval_line: [{ approverUid: 'req-1', status: 'PENDING' }] };
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn() });

    try {
      await createApprovalRequest('COMP-A', payload, 'req-1');
      expect.fail('Should throw 400');
    } catch (err: any) {
      expect(err.status).toBe(400);
      expect(err.message).toContain('기안자 본인은 결재선에 포함될 수 없습니다');
    }
  });

  it('routes doc_type === 휴가신청서 to LeaveRequests with validated leave fields', async () => {
    const addMock = vi.fn().mockResolvedValue({ id: 'leave-req-123' });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({ company_code: 'COMP-A', user_name: uid === 'u1' ? '신청자' : '결재자', join_date: '2025-01-01', work_type: '근무자' }),
              }),
            })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
              get: vi.fn().mockResolvedValue({ empty: true, docs: [] }), add: addMock,
            })),
          })),
        };
      }),
    });

    const payload = {
      doc_type: '휴가신청서', title: '휴가신청서', type: 'SICK',
      start_date: '2026-10-01', end_date: '2026-10-01', reason: '병원 진료',
      approval_line: [{ approverUid: 'manager-1', status: 'PENDING' }],
      branch: '강남지점',
      is_enterprise_auto: false,
      unwanted_hacker_field: 'MALICIOUS_DATA',
    };

    const res = await createApprovalRequest('COMP-A', payload, 'u1');
    expect(res.id).toBe('leave-req-123');
    expect(addMock).toHaveBeenCalledTimes(1);

    const savedDoc = addMock.mock.calls[0][0];
    expect(savedDoc.doc_type).toBe('휴가신청서');
    expect(savedDoc.type).toBe('SICK');
    expect(savedDoc.leave_bucket).toBeNull();
    expect(savedDoc.employee_name).toBe('신청자');
    expect(savedDoc.branch).toBe('강남지점');
    expect(savedDoc.is_enterprise_auto).toBe(false);
    expect(savedDoc.unwanted_hacker_field).toBeUndefined();
  });

  it('rejects 휴가신청서 when leave validation fails (e.g. invalid date) with 0 writes', async () => {
    const addMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({ company_code: 'COMP-A', user_name: '신청자', join_date: null }),
              }),
            })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
              get: vi.fn().mockResolvedValue({ empty: true, docs: [] }), add: addMock,
            })),
          })),
        };
      }),
    });

    const invalid = { doc_type: '휴가신청서', type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-01' };
    await expect(createApprovalRequest('COMP-A', invalid, 'u1')).rejects.toThrow();
    expect(addMock).toHaveBeenCalledTimes(0);
  });
});
