import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyUser = vi.fn();
  return { companyDocGet, verifyUser };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

let txFixtures: any[] = [];

const makeTxQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeTxQueryMock(filtered);
    }),
    limit: vi.fn(() => ({
      get: vi.fn(async () => ({
        docs: fixtures.map((f) => ({
          id: f.id,
          data: () => f,
        })),
      })),
    })),
  };
  return q;
};

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Lists') {
                return {
                  doc: vi.fn(() => ({
                    collection: vi.fn(() => ({
                      doc: vi.fn(() => ({
                        get: async () => ({
                          exists: true,
                          id: 'item-1',
                          data: () => ({ item_name: '테스트자재', quantity: 10, is_deleted: false }),
                        }),
                      })),
                    })),
                  })),
                };
              }
              if (subCol === 'Inventory_Transactions') {
                return makeTxQueryMock(txFixtures);
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  },
}));

import { GET } from './route';

describe('GET /api/inventory/item-history branch isolation (BRF1)', () => {
  const nowIso = new Date().toISOString();

  beforeEach(() => {
    vi.clearAllMocks();
    txFixtures = [
      { id: 'tx-1', item_id: 'item-1', list_id: 'list-1', branch_uid: 'B1', created_at: nowIso },
      { id: 'tx-2', item_id: 'item-1', list_id: 'list-1', branch_uid: 'B2', created_at: nowIso },
      { id: 'tx-3', item_id: 'item-1', list_id: 'list-1', branch_uid: '공통', created_at: nowIso },
      { id: 'tx-4', item_id: 'item-1', list_id: 'list-1', created_at: nowIso },
    ];
  });

  const makeReq = () =>
    new NextRequest('http://localhost/api/inventory/item-history?listId=list-1&itemId=item-1');

  it('(a) off·지점 직원 -> 변경 전과 동일 (모든 트랜잭션 포함)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const txIds = json.transactions.map((t: any) => t.id);
    expect(txIds).toContain('tx-1');
    expect(txIds).toContain('tx-2');
    expect(txIds).toContain('tx-3');
    expect(txIds).toContain('tx-4');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const txIds = json.transactions.map((t: any) => t.id);
    expect(txIds).toContain('tx-1');
    expect(txIds).toContain('tx-3');
    expect(txIds).not.toContain('tx-2');
    expect(txIds).not.toContain('tx-4');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(c) on·이사·master -> 전부 포함', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'master', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const txIds = json.transactions.map((t: any) => t.id);
    expect(txIds).toContain('tx-1');
    expect(txIds).toContain('tx-2');
    expect(txIds).toContain('tx-3');
    expect(txIds).toContain('tx-4');
  });

  it('(d) Companies 읽기 1회 검증', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    await GET(makeReq());
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
