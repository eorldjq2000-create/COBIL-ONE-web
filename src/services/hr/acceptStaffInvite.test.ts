import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acceptStaffInvite } from './acceptStaffInvite';
import { Transaction, DocumentReference } from 'firebase-admin/firestore';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  deleteField: vi.fn(() => 'delete-sentinel'),
  increment: vi.fn((n) => `increment-${n}`),
  serverTimestamp: vi.fn(() => 'server-timestamp'),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    delete: mocks.deleteField,
    increment: mocks.increment,
    serverTimestamp: mocks.serverTimestamp,
  },
}));

describe('acceptStaffInvite service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('accepts valid invite, cleans personal data, and increments company rev', async () => {
    const company_code = 'COMP-A';
    const futureDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 10);
    const inviteDocRef = { id: 'invite-1' };
    const companyDocRef = { id: 'COMP-A' } as unknown as DocumentReference;
    const updateMock = vi.fn();

    const transaction = {
      get: vi.fn().mockResolvedValue({
        empty: false,
        docs: [{
          id: 'invite-1',
          ref: inviteDocRef,
          data: () => ({
            name: '김민수',
            rank: '과장',
            department: '영업',
            join_date: '2026-03-01',
            employee_id: 'A-102',
            phone: '01011112222',
            branch: '강남본점',
            status: 'PENDING',
            expires_at: { toDate: () => futureDate },
          }),
        }],
      }),
      update: updateMock,
    } as unknown as Transaction;

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({ where: vi.fn(() => ({})) })),
        })),
      })),
    });

    const res = await acceptStaffInvite({
      transaction,
      company_code,
      inviteCode: 'ABCD-EFGH-JKL2',
      uid: 'user-uid-1',
      companyRef: companyDocRef,
    });

    expect(res.user_name).toBe('김민수');
    expect(res.rank).toBe('과장');
    expect(res.branch).toBe('강남본점');
    expect(res.permission_level).toBe(4);

    expect(updateMock).toHaveBeenCalledWith(
      inviteDocRef,
      expect.objectContaining({ status: 'ACCEPTED', accepted_uid: 'user-uid-1', email: 'delete-sentinel' })
    );
    expect(updateMock).toHaveBeenCalledWith(
      companyDocRef,
      expect.objectContaining({ invite_quota_rev: 'increment-1' })
    );
  });

  it('rejects with INVALID_INVITE when invite code not found or expired', async () => {
    const updateMock = vi.fn();
    const transaction = {
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
      update: updateMock,
    } as unknown as Transaction;

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({ where: vi.fn(() => ({})) })),
        })),
      })),
    });

    await expect(
      acceptStaffInvite({
        transaction,
        company_code: 'COMP-A',
        inviteCode: 'NON-EXISTENT',
        uid: 'user-uid-2',
      })
    ).rejects.toThrow('유효하지 않은 초대 코드입니다.');

    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rejects already accepted invite and enforces single success on concurrent attempts', async () => {
    const inviteState = {
      status: 'PENDING',
      expires_at: { toDate: () => new Date(Date.now() + 100000) },
    };

    const runSimulatedAttempt = async (uid: string) => {
      const updateMock = vi.fn((_ref, updates) => {
        if (updates.status) inviteState.status = updates.status;
      });
      const transaction = {
        get: vi.fn().mockImplementation(async () => ({
          empty: false,
          docs: [{
            id: 'invite-shared',
            ref: { id: 'invite-shared' },
            data: () => ({ name: '공유직원', status: inviteState.status, expires_at: inviteState.expires_at }),
          }],
        })),
        update: updateMock,
      } as unknown as Transaction;

      return await acceptStaffInvite({
        transaction,
        company_code: 'COMP-A',
        inviteCode: 'SHARED-CODE',
        uid,
      });
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({ where: vi.fn(() => ({})) })),
        })),
      })),
    });

    const firstRes = await runSimulatedAttempt('uid-1');
    expect(firstRes.user_name).toBe('공유직원');
    expect(inviteState.status).toBe('ACCEPTED');

    await expect(runSimulatedAttempt('uid-2')).rejects.toThrow('이미 사용되었거나 유효하지 않은 초대 코드입니다.');
  });
});
