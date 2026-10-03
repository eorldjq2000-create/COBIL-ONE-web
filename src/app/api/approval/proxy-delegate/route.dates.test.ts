import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { NextRequest } from 'next/server';
import { toKstDateString } from '@/lib/kst';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('/api/approval/proxy-delegate dates & concurrency tests', () => {
  let mockSet: Mock;
  let activeDelegations: Array<{ start_date: string; end_date: string; delegator_uid: string; status: string }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn().mockResolvedValue(undefined);
    activeDelegations = [];

    mocks.verifyUser.mockResolvedValue({
      userData: { company_code: 'COMP-A', uid: 'user-delegator', user_name: 'Delegator' },
    });

    const mockLockDocRef = {
      id: 'user-delegator',
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
      set: vi.fn().mockResolvedValue(undefined),
    };

    const mockUserDocRef = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          company_code: 'COMP-A',
          is_approved: true,
          user_name: 'Proxy Staff',
          status: 'ACTIVE',
        }),
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Users') return { doc: () => mockUserDocRef };
        if (col === 'Companies') {
          return {
            doc: () => ({
              collection: (subCol: string) => {
                if (subCol === 'ProxyDelegations') {
                  return {
                    doc: () => ({
                      id: 'del-generated-id',
                      set: mockSet,
                    }),
                    where: () => ({
                      where: () => ({
                        get: vi.fn(async () => ({
                          docs: activeDelegations.map((d) => ({ data: () => d })),
                        })),
                      }),
                    }),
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
            return {
              docs: activeDelegations.map((d) => ({ data: () => d })),
            };
          }),
          set: vi.fn((ref: any, data: any) => {
            if (ref?.id === 'del-generated-id') {
              activeDelegations.push(data);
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
    POST(
      new NextRequest('http://localhost:3000/api/approval/proxy-delegate', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    );

  it('allows 90 days from future start date with 201, rejects 91 days with 400', async () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 10);
    const startStr = toKstDateString(futureDate);

    const d90 = new Date(`${startStr}T00:00:00Z`);
    d90.setUTCDate(d90.getUTCDate() + 90);
    const end90Str = d90.toISOString().slice(0, 10);

    const d91 = new Date(`${startStr}T00:00:00Z`);
    d91.setUTCDate(d91.getUTCDate() + 91);
    const end91Str = d91.toISOString().slice(0, 10);

    const res90 = await postReq({
      proxy_uid: 'user-proxy',
      start_date: startStr,
      end_date: end90Str,
    });
    expect(res90.status).toBe(201);

    const res91 = await postReq({
      proxy_uid: 'user-proxy',
      start_date: startStr,
      end_date: end91Str,
    });
    expect(res91.status).toBe(400);
  });

  it('rejects array date input and non-existent date 2026-02-30 with 400', async () => {
    const today = toKstDateString();

    const resArray = await postReq({
      proxy_uid: 'user-proxy',
      start_date: [today],
      end_date: today,
    });
    expect(resArray.status).toBe(400);

    const resInvalidDay = await postReq({
      proxy_uid: 'user-proxy',
      start_date: '2026-02-30',
      end_date: '2026-03-05',
    });
    expect(resInvalidDay.status).toBe(400);
  });

  it('detects overlapping dates: second request in the same period returns 409', async () => {
    const today = toKstDateString();
    const d5 = new Date();
    d5.setDate(d5.getDate() + 5);
    const end5 = toKstDateString(d5);

    const res1 = await postReq({
      proxy_uid: 'user-proxy',
      start_date: today,
      end_date: end5,
    });
    expect(res1.status).toBe(201);

    const res2 = await postReq({
      proxy_uid: 'user-proxy',
      start_date: today,
      end_date: end5,
    });
    expect(res2.status).toBe(409);
  });
});
