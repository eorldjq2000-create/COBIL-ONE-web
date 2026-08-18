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
});
