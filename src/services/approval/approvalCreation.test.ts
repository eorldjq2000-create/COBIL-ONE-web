import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { createApprovalRequest } from './approvalCreation';

describe('services/approval/approvalCreation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns existing document if idempotency_key is duplicate', async () => {
    const existingDoc = { id: 'appr-dup-1', data: () => ({}) };

    const queryMock = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({
        empty: false,
        docs: [existingDoc],
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => queryMock),
        })),
      })),
    });

    const result = await createApprovalRequest(
      'COMP-A',
      { idempotency_key: 'key-duplicate', title: 'Test Request' },
      'user-1'
    );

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

    const ceoDoc = {
      id: 'ceo-uid',
      data: () => ({ user_name: 'CEO Boss', rank: '대표', role: 'master' }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((name: string) => {
        if (name === 'Users') {
          return {
            where: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ empty: false, docs: [ceoDoc] }),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => queryMockEmpty),
          })),
        };
      }),
    });

    const result = await createApprovalRequest(
      'COMP-A',
      { title: 'New Budget Request', amount: 1000000 },
      'requester-uid-1'
    );

    expect(result.id).toBe('appr-new-777');
    expect(addMock).toHaveBeenCalledWith(
      expect.objectContaining({
        requester_uid: 'requester-uid-1',
        approval_line: expect.arrayContaining([
          expect.objectContaining({ uid: 'ceo-uid', status: 'PENDING' }),
        ]),
      })
    );
  });

  it('overwrites client-specified uid, status, pending_since with server-determined values', async () => {
    const addMock = vi.fn().mockResolvedValue({ id: 'appr-new-888' });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((name: string) => {
        if (name === 'Users') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({ company_code: 'COMP-A' }),
              }),
            })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              add: addMock,
            })),
          })),
        };
      }),
    });

    const maliciousPayload = {
      title: 'Vacation',
      uid: 'victim-uid',
      requester_uid: 'victim-uid',
      status: 'APPROVED',
      pending_since: '2020-01-01T00:00:00.000Z',
      current_step_index: 99,
      approval_line: [{ approverUid: 'manager-1', status: 'PENDING' }],
    };

    const result = await createApprovalRequest('COMP-A', maliciousPayload, 'real-requester-uid');

    expect(result.id).toBe('appr-new-888');
    expect(addMock).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: 'real-requester-uid',
        requester_uid: 'real-requester-uid',
        status: 'PENDING',
        current_step_index: 0,
        pending_since: expect.any(String),
      })
    );
    const savedData = addMock.mock.calls[0][0];
    expect(savedData.pending_since).not.toBe('2020-01-01T00:00:00.000Z');
  });

  it('rejects creation when requester is included in the approval line with 400', async () => {
    const payload = {
      title: 'Self-approval Attempt',
      approval_line: [{ approverUid: 'requester-1', status: 'PENDING' }],
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(),
    });

    try {
      await createApprovalRequest('COMP-A', payload, 'requester-1');
      expect.fail('Should have thrown 400 error');
    } catch (err: any) {
      expect(err.status).toBe(400);
      expect(err.message).toContain('기안자 본인은 결재선에 포함될 수 없습니다.');
    }
  });
});
