import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

function createMockDb(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>,
  onDoc?: (id: string) => void,
) {
  return {
    collection: vi.fn(() => ({
      doc: vi.fn((docId: string) => {
        onDoc?.(docId);
        return {
          collection: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ docs }),
          })),
        };
      }),
    })),
  };
}

describe('GET /api/sales/receivables', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('출하 11,000 + 수금 -5,000 → 미수 6,000 집계가 정상 동작한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const docs = [
      {
        id: 'S1',
        data: () => ({
          type: 'SALE',
          client_id: 'c1',
          client_name: '거래처A',
          amount: 11000,
          occurred_at: '2026-09-01',
        }),
      },
      {
        id: 'C1',
        data: () => ({
          type: 'COLLECTION',
          client_id: 'c1',
          client_name: '거래처A',
          amount: -5000,
          occurred_at: '2026-09-02',
        }),
      },
    ];
    mocks.getAdminDb.mockReturnValue(createMockDb(docs));

    const res = await GET(new NextRequest('http://localhost:3000/api/sales/receivables'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.clients).toEqual([{
      client_id: 'c1',
      client_name: '거래처A',
      totalSales: 11000,
      totalCollected: 5000,
      receivable: 6000,
      lastActivityAt: '2026-09-02',
    }]);
  });

  it('다른 회사 문서가 섞이지 않고 인증된 회사의 clientReceivables 만 조회한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b',
      userData: { company_code: 'company-isolated', role: 'admin' },
    });

    const onDoc = vi.fn();
    mocks.getAdminDb.mockReturnValue(createMockDb([], onDoc));

    const res = await GET(new NextRequest('http://localhost:3000/api/sales/receivables'));
    expect(res.status).toBe(200);
    expect(onDoc).toHaveBeenCalledWith('company-isolated');
  });

  it('type 이 없는 옛 문서는 집계 및 목록에서 제외된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const docs = [
      { id: 'LEGACY', data: () => ({ client_id: 'c-old', client_name: '옛날고객', amount: 50000 }) },
      { id: 'S2', data: () => ({ type: 'SALE', client_id: 'c2', client_name: '신규고객', amount: 20000, occurred_at: '2026-09-03' }) },
    ];
    mocks.getAdminDb.mockReturnValue(createMockDb(docs));

    const res = await GET(new NextRequest('http://localhost:3000/api/sales/receivables'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.clients).toHaveLength(1);
    expect(body.clients[0].client_id).toBe('c2');
    expect(body.clients[0].totalSales).toBe(20000);
  });

  it('client_id 지정 시 최근 50건 내역과 누적 잔액(balance)을 계산하여 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const docs = [
      {
        id: 'S1',
        data: () => ({
          type: 'SALE',
          client_id: 'target',
          client_name: '타겟',
          amount: 11000,
          occurred_at: '2026-09-01',
          ref_type: 'SHIPMENT',
          ref_id: 'SHP-001',
        }),
      },
      {
        id: 'C1',
        data: () => ({
          type: 'COLLECTION',
          client_id: 'target',
          client_name: '타겟',
          amount: -5000,
          occurred_at: '2026-09-05',
          ref_type: 'COLLECTION',
          ref_id: 'COL-001',
        }),
      },
      {
        id: 'SO',
        data: () => ({
          type: 'SALE',
          client_id: 'other',
          client_name: '다른',
          amount: 30000,
          occurred_at: '2026-09-02',
        }),
      },
    ];
    mocks.getAdminDb.mockReturnValue(createMockDb(docs));

    const res = await GET(new NextRequest('http://localhost:3000/api/sales/receivables?client_id=target'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entries).toEqual([
      { occurred_at: '2026-09-01', type: 'SALE', amount: 11000, ref_type: 'SHIPMENT', ref_id: 'SHP-001', balance: 11000 },
      { occurred_at: '2026-09-05', type: 'COLLECTION', amount: -5000, ref_type: 'COLLECTION', ref_id: 'COL-001', balance: 6000 },
    ]);
    expect(body.entriesByClient['target']).toHaveLength(2);
  });
});
