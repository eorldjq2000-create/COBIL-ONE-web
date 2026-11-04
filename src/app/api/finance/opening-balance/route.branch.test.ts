import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  assertMonthOpen: vi.fn(),
  logWORMEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/finance/monthLock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance/monthLock')>();
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

let mockTxSets: any[];

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((sub: string) => ({
              doc: vi.fn((docId?: string) => ({
                id: docId || 'mock_opening_entry_id',
                collectionName: sub,
              })),
              where: vi.fn(() => ({
                collectionName: 'opening_query',
              })),
            })),
          })),
        };
      }
      return { doc: vi.fn() };
    }),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn().mockResolvedValue({
          forEach: () => {},
        }),
        set: vi.fn((ref: any, data: any) => {
          mockTxSets.push({ ref, data });
        }),
      };
      return cb(tx);
    }),
  },
}));

import { POST } from './route';

const createReq = (body: any) =>
  new NextRequest('http://localhost:3000/api/finance/opening-balance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('opening-balance branch isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTxSets = [];
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.logWORMEvent.mockResolvedValue({ logId: 'w1' });
  });

  const validPayload = {
    base_date: '2026-01-01',
    lines: [
      { account_code: '101', debit: 500000, credit: 0 },
    ],
    acknowledgeBalancingTo375: true,
    expectedBalancingAmount: 500000,
    expectedBalancingSide: 'credit',
  };

  it('(a) 작성자 branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b1',
      userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B1' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    expect(mockTxSets.length).toBe(1);
    const savedDoc = mockTxSets[0].data;
    expect(savedDoc.branch_uid).toBe('B1');
    expect(savedDoc).toEqual(expect.objectContaining({
      type: 'MANUAL',
      date: '2026-01-01',
      source: 'OPENING',
      created_by: 'user_b1',
      creator_name: '관리자',
      company_code: 'COMP_A',
      branch_uid: 'B1',
    }));
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_hq',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    expect(mockTxSets.length).toBe(1);
    expect(mockTxSets[0].data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b2',
      userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B2' },
    });

    const res = await POST(createReq({ ...validPayload, branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    expect(mockTxSets.length).toBe(1);
    expect(mockTxSets[0].data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_staff',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(403);
    expect(mockTxSets.length).toBe(0);
  });
});
