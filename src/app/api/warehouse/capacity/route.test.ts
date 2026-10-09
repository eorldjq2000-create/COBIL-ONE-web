import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: true }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';

function createMockDb(opts: {
  branchIsolation?: boolean;
  warehouses: Array<{
    id: string;
    list_name: string;
    branch_uid?: string | null;
    capacity_pallets?: number | null;
    is_deleted?: boolean;
    items?: Array<{ quantity: number; units_per_pallet?: number | null; is_deleted?: boolean }>;
  }>;
}) {
  return {
    collection: vi.fn((coll: string) => {
      if (coll === 'Companies') {
        return {
          doc: vi.fn((cc: string) => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ branch_isolation: opts.branchIsolation ?? true }),
            })),
            collection: vi.fn((subColl: string) => {
              if (subColl === 'Inventory_Lists') {
                return {
                  get: vi.fn(async () => ({
                    docs: opts.warehouses.map((wh) => ({
                      id: wh.id,
                      data: () => ({
                        list_name: wh.list_name,
                        branch_uid: wh.branch_uid,
                        capacity_pallets: wh.capacity_pallets,
                        is_deleted: wh.is_deleted ?? false,
                      }),
                    })),
                  })),
                };
              }
              if (subColl === 'Lists') {
                return {
                  doc: vi.fn((whId: string) => {
                    const wh = opts.warehouses.find((w) => w.id === whId);
                    return {
                      collection: vi.fn((itemsColl: string) => ({
                        get: vi.fn(async () => ({
                          docs: (wh?.items || []).map((it, idx) => ({
                            id: `item_${idx}`,
                            data: () => it,
                          })),
                        })),
                      })),
                    };
                  }),
                };
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  };
}

describe('GET /api/warehouse/capacity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('filters warehouses for branch user so they only see their own branch', async () => {
    (verifyUser as any).mockResolvedValue({
      uid: 'user_branch',
      userData: {
        company_code: 'TEST_CC',
        role: 'member',
        rank: '사원',
        branch_uid: 'BR_SEOUL',
      },
    });

    const mockDb = createMockDb({
      branchIsolation: true,
      warehouses: [
        { id: 'wh_seoul', list_name: '서울창고', branch_uid: 'BR_SEOUL', capacity_pallets: 100 },
        { id: 'wh_busan', list_name: '부산창고', branch_uid: 'BR_BUSAN', capacity_pallets: 200 },
      ],
    });
    (getAdminDb as any).mockReturnValue(mockDb);

    const req = new NextRequest('http://localhost:3000/api/warehouse/capacity');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.warehouses.length).toBe(1);
    expect(body.warehouses[0].id).toBe('wh_seoul');
    expect(body.warehouses[0].capacity).toBe(100);
  });

  it('allows company-wide user to filter by branches query parameter', async () => {
    (verifyUser as any).mockResolvedValue({
      uid: 'admin_user',
      userData: {
        company_code: 'TEST_CC',
        role: 'admin',
        branch_uid: 'HQ',
      },
    });

    const mockDb = createMockDb({
      branchIsolation: true,
      warehouses: [
        { id: 'wh_seoul', list_name: '서울창고', branch_uid: 'BR_SEOUL', capacity_pallets: 100 },
        { id: 'wh_busan', list_name: '부산창고', branch_uid: 'BR_BUSAN', capacity_pallets: 200 },
      ],
    });
    (getAdminDb as any).mockReturnValue(mockDb);

    const req = new NextRequest('http://localhost:3000/api/warehouse/capacity?branches=BR_BUSAN');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.warehouses.length).toBe(1);
    expect(body.warehouses[0].id).toBe('wh_busan');
    expect(body.warehouses[0].capacity).toBe(200);
  });

  it('returns capacity: null when warehouse has no capacity set', async () => {
    (verifyUser as any).mockResolvedValue({
      uid: 'admin_user',
      userData: {
        company_code: 'TEST_CC',
        role: 'admin',
      },
    });

    const mockDb = createMockDb({
      branchIsolation: false,
      warehouses: [
        {
          id: 'wh_nocap',
          list_name: '미설정창고',
          branch_uid: null,
          capacity_pallets: null,
          items: [{ quantity: 100, units_per_pallet: 20, is_deleted: false }], // 5 pallets
        },
      ],
    });
    (getAdminDb as any).mockReturnValue(mockDb);

    const req = new NextRequest('http://localhost:3000/api/warehouse/capacity');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.warehouses[0].capacity).toBeNull();
    expect(body.warehouses[0].usedPallets).toBe(5);
    expect(body.total.capacity).toBeNull();
    expect(body.total.usedPallets).toBe(5);
  });
});
