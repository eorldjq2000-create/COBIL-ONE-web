import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

function createMockDb(docs: Array<{ id: string; data: () => Record<string, unknown> }>) {
  return {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ docs }),
        })),
      })),
    })),
  };
}

describe('GET /api/sales/receivables - RETURN entries & totalReturned', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('SALE 100,000 + RETURN -30,000 + COLLECTION -20,000 시 미수 잔액 50,000 및 totalReturned가 집계된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'COMP-A', role: 'admin' },
    });

    const docs = [
      {
        id: 'SALE_1',
        data: () => ({
          type: 'SALE', client_id: 'c1', client_name: '거래처1', amount: 100000,
          occurred_at: '2026-10-01',
        }),
      },
      {
        id: 'RETURN_1',
        data: () => ({
          type: 'RETURN', client_id: 'c1', client_name: '거래처1', amount: -30000,
          ref_type: 'SALES_RETURN', occurred_at: '2026-10-02',
        }),
      },
      {
        id: 'COL_1',
        data: () => ({
          type: 'COLLECTION', client_id: 'c1', client_name: '거래처1', amount: -20000,
          occurred_at: '2026-10-03',
        }),
      },
    ];
    mocks.getAdminDb.mockReturnValue(createMockDb(docs));

    const res = await GET(new NextRequest('http://localhost:3000/api/sales/receivables?client_id=c1'));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.clients).toHaveLength(1);
    const client = body.clients[0];
    expect(client.totalSales).toBe(100000);
    expect(client.totalReturned).toBe(30000);
    expect(client.totalCollected).toBe(20000);
    expect(client.receivable).toBe(50000);

    // 상세 entries 검증
    expect(body.entries).toHaveLength(3);
    const returnEntry = body.entries.find((e: any) => e.type === 'RETURN');
    expect(returnEntry).toBeDefined();
    expect(returnEntry.amount).toBe(-30000);
    expect(returnEntry.balance).toBe(70000); // 100000 - 30000
    expect(returnEntry.ref_type).toBe('SALES_RETURN');
  });

  it('비전사 사용자의 경우 다른 지점의 RETURN 문서는 필터링된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-branch',
      userData: { company_code: 'COMP-A', role: 'user', branch: 'BRANCH-BUSAN' },
    });

    const docs = [
      {
        id: 'SALE_BUSAN',
        data: () => ({
          type: 'SALE', client_id: 'c1', client_name: '거래처1', amount: 50000,
          branch_id: 'BRANCH-BUSAN', occurred_at: '2026-10-01',
        }),
      },
      {
        id: 'RETURN_SEOUL',
        data: () => ({
          type: 'RETURN', client_id: 'c1', client_name: '거래처1', amount: -20000,
          branch_id: 'BRANCH-SEOUL', occurred_at: '2026-10-02',
        }),
      },
    ];
    mocks.getAdminDb.mockReturnValue(createMockDb(docs));

    const res = await GET(new NextRequest('http://localhost:3000/api/sales/receivables'));
    expect(res.status).toBe(200);

    const body = await res.json();
    const client = body.clients[0];
    expect(client.totalSales).toBe(50000);
    expect(client.totalReturned || 0).toBe(0); // 서울 지점 반품은 제외됨
    expect(client.receivable).toBe(50000);
  });
});
