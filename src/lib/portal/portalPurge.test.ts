import { describe, it, expect, vi } from 'vitest';
import { purgePortalForCompany } from './portalPurge';

interface MockDoc {
  id: string;
  ref: {
    delete: ReturnType<typeof vi.fn>;
  };
  data: () => Record<string, unknown>;
}

function createMockDb(store: {
  PortalUsers: MockDoc[];
  PortalInvites: MockDoc[];
  PortalEmailClaims: MockDoc[];
}) {
  const recursiveDelete = vi.fn().mockResolvedValue(undefined);

  const collection = vi.fn().mockImplementation((colName: keyof typeof store) => {
    return {
      where: vi.fn().mockImplementation((field: string, op: string, val: unknown) => {
        return {
          get: vi.fn().mockImplementation(async () => {
            const list = store[colName] || [];
            const matched = list.filter((doc) => {
              const d = doc.data();
              return op === '==' ? d[field] === val : false;
            });
            return {
              docs: matched,
            };
          }),
        };
      }),
    };
  });

  return {
    db: { collection, recursiveDelete } as any,
    recursiveDelete,
  };
}

describe('portalPurge', () => {
  it('포털 사용자 3명(1명 user-not-found 무시) 시 정상 삭제 및 다른 회사 문서는 미삭제', async () => {
    const userA1 = { id: 'u1', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_A' }) };
    const userA2 = { id: 'u2', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_A' }) };
    const userA3 = { id: 'u3', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_A' }) };
    const userB = { id: 'u_other', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_B' }) };

    const inviteA1 = { id: 'inv1', ref: { delete: vi.fn().mockResolvedValue(undefined) }, data: () => ({ company_code: 'COMP_A' }) };
    const inviteA2 = { id: 'inv2', ref: { delete: vi.fn().mockResolvedValue(undefined) }, data: () => ({ company_code: 'COMP_A' }) };
    const inviteB = { id: 'inv_other', ref: { delete: vi.fn().mockResolvedValue(undefined) }, data: () => ({ company_code: 'COMP_B' }) };

    const claimA1 = { id: 'claim1', ref: { delete: vi.fn().mockResolvedValue(undefined) }, data: () => ({ company_code: 'COMP_A' }) };
    const claimA2 = { id: 'claim2', ref: { delete: vi.fn().mockResolvedValue(undefined) }, data: () => ({ company_code: 'COMP_A' }) };
    const claimB = { id: 'claim_other', ref: { delete: vi.fn().mockResolvedValue(undefined) }, data: () => ({ company_code: 'COMP_B' }) };

    const { db, recursiveDelete } = createMockDb({
      PortalUsers: [userA1, userA2, userA3, userB],
      PortalInvites: [inviteA1, inviteA2, inviteB],
      PortalEmailClaims: [claimA1, claimA2, claimB],
    });

    const mockAuth = {
      deleteUsers: vi.fn().mockResolvedValue({
        failureCount: 1,
        errors: [
          {
            index: 1,
            error: { code: 'auth/user-not-found', message: 'User not found in Auth' },
          },
        ],
      }),
    };

    const res = await purgePortalForCompany(db, mockAuth, 'COMP_A');

    // 1. 결과 건수 확인
    expect(res).toEqual({
      portal_users: 3,
      invites: 2,
      email_claims: 2,
    });

    // 2. Auth deleteUsers 1회 호출
    expect(mockAuth.deleteUsers).toHaveBeenCalledTimes(1);
    expect(mockAuth.deleteUsers).toHaveBeenCalledWith(['u1', 'u2', 'u3']);

    // 3. recursiveDelete 3회 호출
    expect(recursiveDelete).toHaveBeenCalledTimes(3);
    expect(recursiveDelete).toHaveBeenCalledWith(userA1.ref);
    expect(recursiveDelete).toHaveBeenCalledWith(userA2.ref);
    expect(recursiveDelete).toHaveBeenCalledWith(userA3.ref);
    expect(recursiveDelete).not.toHaveBeenCalledWith(userB.ref);

    // 4. 초대 2, 예약 2 삭제
    expect(inviteA1.ref.delete).toHaveBeenCalledTimes(1);
    expect(inviteA2.ref.delete).toHaveBeenCalledTimes(1);
    expect(inviteB.ref.delete).toHaveBeenCalledTimes(0);

    expect(claimA1.ref.delete).toHaveBeenCalledTimes(1);
    expect(claimA2.ref.delete).toHaveBeenCalledTimes(1);
    expect(claimB.ref.delete).toHaveBeenCalledTimes(0);
  });

  it('deleteUsers 가 다른 오류로 실패하면 throw 하고 문서 삭제는 0회 실행된다', async () => {
    const userA = { id: 'u1', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_A' }) };
    const inviteA = { id: 'inv1', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_A' }) };
    const claimA = { id: 'claim1', ref: { delete: vi.fn() }, data: () => ({ company_code: 'COMP_A' }) };

    const { db, recursiveDelete } = createMockDb({
      PortalUsers: [userA],
      PortalInvites: [inviteA],
      PortalEmailClaims: [claimA],
    });

    const mockAuth = {
      deleteUsers: vi.fn().mockResolvedValue({
        failureCount: 1,
        errors: [
          {
            index: 0,
            error: { code: 'auth/internal-error', message: 'Auth service down' },
          },
        ],
      }),
    };

    await expect(purgePortalForCompany(db, mockAuth, 'COMP_A')).rejects.toThrow('Auth service down');

    // 문서 삭제 0회 확인
    expect(recursiveDelete).toHaveBeenCalledTimes(0);
    expect(inviteA.ref.delete).toHaveBeenCalledTimes(0);
    expect(claimA.ref.delete).toHaveBeenCalledTimes(0);
  });

  it('1001명의 사용자인 경우 deleteUsers 를 2회 청크 분할 호출한다 (1000 + 1)', async () => {
    const users = Array.from({ length: 1001 }, (_, i) => ({
      id: `uid_${i}`,
      ref: { delete: vi.fn() },
      data: () => ({ company_code: 'COMP_LARGE' }),
    }));

    const { db, recursiveDelete } = createMockDb({
      PortalUsers: users,
      PortalInvites: [],
      PortalEmailClaims: [],
    });

    const mockAuth = {
      deleteUsers: vi.fn().mockResolvedValue({ failureCount: 0 }),
    };

    const res = await purgePortalForCompany(db, mockAuth, 'COMP_LARGE');

    expect(res.portal_users).toBe(1001);
    expect(mockAuth.deleteUsers).toHaveBeenCalledTimes(2);
    expect(mockAuth.deleteUsers.mock.calls[0][0]).toHaveLength(1000);
    expect(mockAuth.deleteUsers.mock.calls[1][0]).toHaveLength(1);
    expect(recursiveDelete).toHaveBeenCalledTimes(1001);
  });
});
