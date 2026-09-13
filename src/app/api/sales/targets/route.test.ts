import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

let mockSet: any, mockTargetDocData: any, mockSnapshotDocData: any;
let capturedCollection: string | undefined, capturedCompany: string | undefined;
let capturedSubCollection: string | undefined, capturedDocId: string | undefined;
let capturedCollectionCalls: string[] = [];
let capturedSubCollectionCalls: string[] = [];
let capturedCalls: Array<{ collection: string; companyId: string; subCollection: string; docId: string }> = [];

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => {
      capturedCollection = col;
      capturedCollectionCalls.push(col);
      return {
        doc: (companyId: string) => {
          capturedCompany = companyId;
          return {
            collection: (subCol: string) => {
              capturedSubCollection = subCol;
              capturedSubCollectionCalls.push(subCol);
              return {
                doc: (docId: string) => {
                  capturedDocId = docId;
                  capturedCalls.push({ collection: col, companyId, subCollection: subCol, docId });
                  return {
                    get: vi.fn(async () => {
                      if (subCol === 'sales_targets') return { exists: mockTargetDocData !== null, data: () => mockTargetDocData };
                      if (subCol === 'sales_snapshots') return { exists: mockSnapshotDocData !== null, data: () => mockSnapshotDocData };
                      return { exists: false, data: () => null };
                    }),
                    set: mockSet,
                  };
                },
              };
            },
          };
        },
      };
    },
  },
}));

import { GET, PUT } from './route';

describe('API /api/sales/targets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn().mockResolvedValue(undefined);
    mockTargetDocData = null;
    mockSnapshotDocData = null;
    capturedCollection = capturedCompany = capturedSubCollection = capturedDocId = undefined;
    capturedCollectionCalls = [];
    capturedSubCollectionCalls = [];
    capturedCalls = [];
  });

  it('1. 비인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const getRes = await GET(new NextRequest('http://localhost/api/sales/targets'));
    expect(getRes.status).toBe(401);

    const putRes = await PUT(
      new NextRequest('http://localhost/api/sales/targets', {
        method: 'PUT',
        body: JSON.stringify({ month: '2026-09', targetRevenue: 1000000 }),
      })
    );
    expect(putRes.status).toBe(401);
  });

  it('2. staff PUT -> 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'staff_1', userData: { company_code: 'COMPANY_A', role: 'staff' } });
    const res = await PUT(
      new NextRequest('http://localhost/api/sales/targets', {
        method: 'PUT',
        body: JSON.stringify({ month: '2026-09', targetRevenue: 1000000 }),
      })
    );
    expect(res.status).toBe(403);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('3. master PUT -> set 1회, 회사 코드는 토큰 것(본문에 다른 코드 넣어도 무시)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'master_1', userData: { company_code: 'AUTH_COMPANY', role: 'master' } });
    const res = await PUT(
      new NextRequest('http://localhost/api/sales/targets', {
        method: 'PUT',
        body: JSON.stringify({ company_code: 'FAKE_OTHER_COMPANY', month: '2026-09', targetRevenue: 50000000 }),
      })
    );
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(capturedCollection).toBe('Companies');
    expect(capturedCompany).toBe('AUTH_COMPANY');
    expect(capturedSubCollection).toBe('sales_targets');
    expect(capturedDocId).toBe('2026-09');
  });

  it('4. GET: 목표·스냅샷 둘 다 있을 때 달성률 계산', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_1', userData: { company_code: 'AUTH_COMPANY', role: 'staff' } });
    mockTargetDocData = { targetRevenue: 10000000 };
    mockSnapshotDocData = {
      monthly_sales_amount: 5000000,
      updated_at: new Date('2026-09-13T10:00:00.000Z'),
    };

    const res = await GET(new NextRequest('http://localhost/api/sales/targets?month=2026-09'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.targetRevenue).toBe(10000000);
    expect(json.actualRevenue).toBe(5000000);
    expect(json.achievementRate).toBe(50.0);
    expect(json.snapshotUpdatedAt).toBe('2026-09-13T10:00:00.000Z');
    expect(capturedCollection).toBe('Companies');
    expect(capturedCompany).toBe('AUTH_COMPANY');
    expect(capturedCollectionCalls[0]).toBe('Companies');
    expect(capturedSubCollectionCalls).toContain('sales_targets');
    expect(capturedSubCollectionCalls).toContain('sales_snapshots');
    expect(capturedCalls[0].collection).toBe('Companies');
    expect(capturedCalls.map((c) => c.subCollection)).toContain('sales_targets');
    expect(capturedCalls.map((c) => c.subCollection)).toContain('sales_snapshots');
  });

  it('5. 스냅샷 없음 -> actualRevenue: null', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_1', userData: { company_code: 'AUTH_COMPANY', role: 'staff' } });
    mockTargetDocData = { targetRevenue: 10000000 };
    mockSnapshotDocData = null;

    const res = await GET(new NextRequest('http://localhost/api/sales/targets?month=2026-09'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.targetRevenue).toBe(10000000);
    expect(json.actualRevenue).toBeNull();
    expect(json.achievementRate).toBeNull();
    expect(json.snapshotUpdatedAt).toBeNull();
    expect(capturedCollection).toBe('Companies');
  });

  it('6. targetRevenue: -1/"abc"/1e13 -> 400 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'master_1', userData: { company_code: 'AUTH_COMPANY', role: 'master' } });
    const badPayloads = [
      { month: '2026-09', targetRevenue: -1 },
      { month: '2026-09', targetRevenue: 'abc' },
      { month: '2026-09', targetRevenue: 1e13 },
    ];
    for (const body of badPayloads) {
      const res = await PUT(new NextRequest('http://localhost/api/sales/targets', { method: 'PUT', body: JSON.stringify(body) }));
      expect(res.status).toBe(400);
    }
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('7. month 범위 검증: 2026-00, 2026-13 -> 400 (PUT & GET)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'master_1', userData: { company_code: 'AUTH_COMPANY', role: 'master' } });
    for (const invalidMonth of ['2026-00', '2026-13', '2026-99']) {
      const putRes = await PUT(
        new NextRequest('http://localhost/api/sales/targets', {
          method: 'PUT',
          body: JSON.stringify({ month: invalidMonth, targetRevenue: 1000000 }),
        })
      );
      expect(putRes.status).toBe(400);
      const getRes = await GET(new NextRequest(`http://localhost/api/sales/targets?month=${invalidMonth}`));
      expect(getRes.status).toBe(400);
    }
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('8. 스냅샷 금액이 비유한수(NaN 등)일 때: actualRevenue: null, invalidSnapshot: true', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_1', userData: { company_code: 'AUTH_COMPANY', role: 'staff' } });
    mockTargetDocData = { targetRevenue: 10000000 };
    mockSnapshotDocData = { monthly_sales_amount: NaN, updated_at: null };

    const res = await GET(new NextRequest('http://localhost/api/sales/targets?month=2026-09'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.targetRevenue).toBe(10000000);
    expect(json.actualRevenue).toBeNull();
    expect(json.invalidSnapshot).toBe(true);
    expect(capturedCollection).toBe('Companies');
  });
});
