import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { NextRequest } from 'next/server';
import { toKstDateString } from '@/lib/kst';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST, PATCH } from './route';

describe('/api/approval/proxy-delegate route', () => {
  let mockSet: Mock;
  let mockUpdate: Mock;
  let mockUsersDocGet: Mock;
  let mockExistingDelegationsGet: Mock;
  let mockSingleDelegationGet: Mock;
  const today = toKstDateString();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn().mockResolvedValue(undefined);
    mockUpdate = vi.fn().mockResolvedValue(undefined);
    mockUsersDocGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP-A', is_approved: true, user_name: 'Database Name' }),
    });
    mockExistingDelegationsGet = vi.fn().mockResolvedValue({ docs: [] });
    mockSingleDelegationGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ delegator_uid: 'user-self', status: 'ACTIVE' }),
    });

    mocks.verifyUser.mockResolvedValue({
      userData: { company_code: 'COMP-A', uid: 'user-self', user_name: 'Self User' },
    });

    const mockLockDocRef = {
      id: 'user-self',
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
      set: vi.fn().mockResolvedValue(undefined),
    };
    const mockDelegationDocRef = {
      id: 'del-id-123',
      get: mockSingleDelegationGet,
      set: mockSet,
      update: mockUpdate,
    };
    const mockQuery = {
      where: vi.fn().mockReturnThis(),
      get: mockExistingDelegationsGet,
    };

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Users') return { doc: () => ({ get: mockUsersDocGet }) };
        if (col === 'Companies') {
          return {
            doc: () => ({
              collection: (subCol: string) => {
                if (subCol === 'ProxyDelegations') {
                  return {
                    doc: () => mockDelegationDocRef,
                    where: () => mockQuery,
                  };
                }
                if (subCol === 'ProxyDelegationLocks') {
                  return {
                    doc: () => mockLockDocRef,
                  };
                }
                return {};
              },
            }),
          };
        }
        return {};
      },
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          get: vi.fn(async (target: any) => {
            if (target === mockLockDocRef) return mockLockDocRef.get();
            return mockExistingDelegationsGet();
          }),
          set: vi.fn((ref: any, data: any) => {
            if (ref === mockDelegationDocRef || ref?.id === 'del-id-123') {
              return mockSet(data);
            }
            return mockLockDocRef.set(data);
          }),
        };
        return cb(tx);
      }),
    });
  });

  const postReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/approval/proxy-delegate', {
      method: 'POST', body: JSON.stringify(body),
    }));

  it('rejects self-delegation with 400 and zero writes', async () => {
    const res = await postReq({ proxy_uid: 'user-self', start_date: today, end_date: today });
    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('rejects proxy from another company with 400 and zero writes', async () => {
    mockUsersDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ company_code: 'OTHER-COMP', is_approved: true, user_name: 'Other' }),
    });
    const res = await postReq({ proxy_uid: 'user-proxy', start_date: today, end_date: today });
    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('rejects unapproved proxy with 400 and zero writes', async () => {
    mockUsersDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ company_code: 'COMP-A', is_approved: false, user_name: 'Unapproved' }),
    });
    const res = await postReq({ proxy_uid: 'user-proxy', start_date: today, end_date: today });
    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('rejects invalid date format, reversed dates, >90 days, or past end_date with 400', async () => {
    const testCases = [
      { start_date: '2026/10/04', end_date: today },
      { start_date: '2026-10-10', end_date: '2026-10-05' },
      { start_date: '2026-01-01', end_date: '2026-04-10' },
      { start_date: '2020-01-01', end_date: '2020-01-05' },
    ];
    for (const tc of testCases) {
      const res = await postReq({ proxy_uid: 'user-proxy', ...tc });
      expect(res.status).toBe(400);
    }
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('rejects overlapping active delegation with 409', async () => {
    mockExistingDelegationsGet.mockResolvedValueOnce({
      docs: [{ data: () => ({ start_date: today, end_date: today }) }],
    });
    const res = await postReq({ proxy_uid: 'user-proxy', start_date: today, end_date: today });
    expect(res.status).toBe(409);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('successfully creates delegation with proxy_name from Users doc', async () => {
    const res = await postReq({
      proxy_uid: 'user-proxy',
      proxy_name: 'Fake Name',
      start_date: today,
      end_date: today,
      reason: '휴가',
    });
    expect(res.status).toBe(201);
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        proxy_name: 'Database Name',
        delegator_uid: 'user-self',
        status: 'ACTIVE',
      })
    );
  });

  it('PATCH rejects when someone else tries to revoke with 403', async () => {
    mockSingleDelegationGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ delegator_uid: 'other-user', status: 'ACTIVE' }),
    });
    const res = await PATCH(new NextRequest('http://localhost:3000/api/approval/proxy-delegate', {
      method: 'PATCH', body: JSON.stringify({ id: 'del-id-123', status: 'REVOKED' }),
    }));
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('PATCH updates status to REVOKED for delegator self', async () => {
    const res = await PATCH(new NextRequest('http://localhost:3000/api/approval/proxy-delegate', {
      method: 'PATCH', body: JSON.stringify({ id: 'del-id-123', status: 'REVOKED' }),
    }));
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'REVOKED' }));
  });
});
