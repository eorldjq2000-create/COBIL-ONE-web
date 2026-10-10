import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createLotReadDb } from '@/lib/inventory/lots/lotReadTestDb';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

let currentDb: any = null;
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => currentDb,
}));

import { GET } from './route';

describe('GET /api/inventory/lots/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'CC', role: 'admin' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
  });

  it('정상 검색 및 없는 번호 빈 결과', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': {
        lot_number: 'LOT-2026-001',
        item_name: '상품A',
        warehouse_id: 'WH1',
        inventory_item_id: 'I1',
        lot_scheme: 'V2',
        lot_remaining_qty: 50,
        is_open: true,
      },
    });
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=LOT-2026-001'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.results).toHaveLength(1);
    expect(data.results[0].lot_id).toBe('L1');
    expect(data.results[0].remaining).toBe(50);
    expect(data.truncated).toBe(false);

    // 없는 번호 200 빈 결과
    const resNone = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=NONEXIST'));
    expect(resNone.status).toBe(200);
    expect((await resNone.json()).results).toEqual([]);
  });

  it("' L-1 ' 공백 제거 정상 검색", async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': {
        lot_number: 'L-1',
        item_name: '상품A',
        warehouse_id: 'WH1',
        inventory_item_id: 'I1',
        lot_scheme: 'V2',
        lot_remaining_qty: 10,
        is_open: true,
      },
    });
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=%20L-1%20'));
    expect(res.status).toBe(200);
    expect((await res.json()).results).toHaveLength(1);
  });

  it('64자 통과·65자 400·빈 문자열 400·제어문자 400', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
    });
    currentDb = testDb.db;

    // 64자 통과
    const lot64 = 'a'.repeat(64);
    const res64 = await GET(new NextRequest(`http://localhost/api/inventory/lots/search?lot_number=${lot64}`));
    expect(res64.status).toBe(200);

    // 65자 400
    const lot65 = 'a'.repeat(65);
    const res65 = await GET(new NextRequest(`http://localhost/api/inventory/lots/search?lot_number=${lot65}`));
    expect(res65.status).toBe(400);

    // 빈 문자열 400
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number='))).status).toBe(400);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/search'))).status).toBe(400);

    // 제어문자 (\u0000) 400
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=LOT%001'))).status).toBe(400);
  });

  it('같은 번호 다른 창고 2건', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': { lot_number: 'DUP_NUM', warehouse_id: 'WH1', lot_scheme: 'V2' },
      'Companies/CC/InventoryLots/L2': { lot_number: 'DUP_NUM', warehouse_id: 'WH2', lot_scheme: 'V2' },
    });
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=DUP_NUM'));
    expect(res.status).toBe(200);
    expect((await res.json()).results).toHaveLength(2);
  });

  it('지점 격리에서 타 지점 LOT 제외', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: true },
      'Companies/CC/InventoryLots/L_MINE': { lot_number: 'LN_BRANCH', branch_uid: 'B_MY', lot_scheme: 'V2' },
      'Companies/CC/InventoryLots/L_OTHER': { lot_number: 'LN_BRANCH', branch_uid: 'B_OTHER', lot_scheme: 'V2' },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValue({
      uid: 'u_branch',
      userData: { company_code: 'CC', role: 'member', branch_uid: 'B_MY' },
    });

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=LN_BRANCH'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.results).toHaveLength(1);
    expect(data.results[0].lot_id).toBe('L_MINE');
  });

  it('50·51건 truncated 검증', async () => {
    const seed50: Record<string, any> = { 'Companies/CC': { branch_isolation: false } };
    for (let i = 1; i <= 50; i++) {
      seed50[`Companies/CC/InventoryLots/LOT_${i}`] = { lot_number: 'SAME_LOT', lot_scheme: 'V2' };
    }
    currentDb = createLotReadDb(seed50).db;
    const res50 = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=SAME_LOT'));
    expect((await res50.json()).truncated).toBe(false);

    const seed51 = { ...seed50, 'Companies/CC/InventoryLots/LOT_51': { lot_number: 'SAME_LOT', lot_scheme: 'V2' } };
    currentDb = createLotReadDb(seed51).db;
    const res51 = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=SAME_LOT'));
    expect((await res51.json()).truncated).toBe(true);
  });

  it('401·403 시 reads() 0', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': { lot_number: 'AUTH_LOT' },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValueOnce({ error: 'TOKEN_INVALID', status: 401 });
    const res401 = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=AUTH_LOT'));
    expect(res401.status).toBe(401);
    expect(testDb.reads()).toBe(0);

    mockCheckViewPermission.mockResolvedValueOnce(false);
    const res403 = await GET(new NextRequest('http://localhost/api/inventory/lots/search?lot_number=AUTH_LOT'));
    expect(res403.status).toBe(403);
    expect(testDb.reads()).toBe(0);
  });
});
