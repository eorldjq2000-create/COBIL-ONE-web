import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { resolveApproverAuth } from './approvalAuth';

describe('services/approval/approvalAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows approval when it is the users direct turn', async () => {
    const approverUid = 'user-1';
    const mockTransaction = {
      get: vi.fn().mockResolvedValue({
        data: () => ({
          company_code: 'COMP-A',
          is_approved: true,
          rank: '과장',
          user_name: 'Manager Park',
        }),
      }),
    } as any;

    const docMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });

    const result = await resolveApproverAuth(
      mockTransaction,
      'COMP-A',
      approverUid,
      approverUid // stepUid matches approverUid
    );

    expect(result.isMyTurn).toBe(true);
    expect(result.skipReason).toBe('');
    expect(result.approverName).toBe('Manager Park');
  });

  it('throws error when cross-tenant access is attempted', async () => {
    const approverUid = 'user-foreign';
    const mockTransaction = {
      get: vi.fn().mockResolvedValue({
        data: () => ({
          company_code: 'COMP-B', // Different company
          is_approved: true,
        }),
      }),
    } as any;

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: vi.fn() })),
    });

    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', approverUid, 'user-other')
    ).rejects.toThrow('타 회사의 사용자 문서입니다');
  });

  it('allows Master / CEO to execute immediate skip approval', async () => {
    const approverUid = 'master-1';
    const mockTransaction = {
      get: vi.fn().mockResolvedValue({
        data: () => ({
          company_code: 'COMP-A',
          is_approved: true,
          role: 'master',
          rank: '대표',
          user_name: 'CEO',
        }),
      }),
    } as any;

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: vi.fn() })),
    });

    const result = await resolveApproverAuth(
      mockTransaction,
      'COMP-A',
      approverUid,
      'user-step-different'
    );

    expect(result.isMyTurn).toBe(false);
    expect(result.skipReason).toMatch(/직권승인/);
  });

  it('rejects skip approval when approver is 차장 (non-master) with 403', async () => {
    const approverUid = 'deputy-1';
    const mockTransaction = {
      get: vi.fn().mockImplementation(() =>
        Promise.resolve({
          data: () => ({
            company_code: 'COMP-A',
            is_approved: true,
            role: 'staff',
            rank: '차장',
            user_name: 'Deputy Kim',
          }),
          docs: [],
        })
      ),
    } as any;

    const mockQuery: any = {
      where: vi.fn().mockReturnThis(),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => mockQuery),
        })),
      })),
    });

    try {
      await resolveApproverAuth(
        mockTransaction,
        'COMP-A',
        approverUid,
        'user-step-different'
      );
      expect.fail('Should have thrown 403 error');
    } catch (err: any) {
      expect(err.status).toBe(403);
      expect(err.message).toContain('순번 외 직권 승인은 대표(master)만 가능합니다.');
    }
  });

  it('rejects approval when approver is the original requester with 403', async () => {
    const requesterUid = 'user-requester';
    const mockTransaction = {
      get: vi.fn(),
    } as any;

    try {
      await resolveApproverAuth(
        mockTransaction,
        'COMP-A',
        requesterUid,
        requesterUid,
        undefined,
        undefined,
        requesterUid
      );
      expect.fail('Should have thrown 403 error');
    } catch (err: any) {
      expect(err.status).toBe(403);
      expect(err.message).toContain('기안자 본인은 결재를 승인할 수 없습니다.');
    }
  });
});
