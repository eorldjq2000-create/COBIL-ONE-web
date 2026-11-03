import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// 시계 고정 — 월 통계 문서 키(LotMonthStats/2026-10)가 "이번 달"이 되게. 실행 날짜에 따라 깨지던 시험(2026-11 이후 실패)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-15T03:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });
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

describe('GET /api/inventory/lots', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyUser.mockResolvedValue({
      uid: 'u_user',
      userData: { company_code: 'CC', role: 'admin' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
  });

  it('정상 조회 1건 (품목 2개, 식품 1, 월 통계 ratio 0.12)', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, item_name: '식품품목', is_food: true, quantity: 100, lot_assigned_qty: 60 },
      'Companies/CC/Lists/WH1/Items/I2': { lot_tracked: true, item_name: '공산품', is_food: false, quantity: 50, lot_assigned_qty: 50 },
      'Companies/CC/InventoryLots/L1': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 60, lot_number: 'LN1', expiration_date: '2026-10-20' },
      'Companies/CC/InventoryLots/L2': { warehouse_id: 'WH1', inventory_item_id: 'I2', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 25, lot_number: 'LN2', expiration_date: null },
      'Companies/CC/InventoryLots/L3': { warehouse_id: 'WH1', inventory_item_id: 'I2', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 25, lot_number: 'LN3', expiration_date: null },
      'Companies/CC/LotMovements/AO1': { type: 'AUTO_OUT', warehouse_id: 'WH1', inventory_item_id: 'I1', unresolved: true },
      'Companies/CC/LotMovements/AO2': { type: 'AUTO_OUT', warehouse_id: 'WH1', inventory_item_id: 'I1', unresolved: false }, // 해결됨
      'Companies/CC/LotMonthStats/2026-10': { lot_out_qty: 100, unassigned_qty: 12 },
    });
    currentDb = testDb.db;

    const req = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.warehouse.name).toBe('중앙창고');
    expect(data.month_ratio).toBe(0.12);
    expect(data.warn_pct).toBe(10);
    expect(data.items).toHaveLength(2);
    expect(data.items[0].auto_out_pending).toBe(1);
    expect(data.items[0].unconfirmed_food).toBe(40);
  });

  it('품목 페이징: 51개 조회 후 cursor 로 2번째 페이지 조회', async () => {
    const seed: Record<string, any> = {
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/Inventory_Lists/WH1': { list_name: '창고' },
    };
    for (let i = 1; i <= 51; i++) {
      const id = `item_${String(i).padStart(3, '0')}`;
      seed[`Companies/CC/Lists/WH1/Items/${id}`] = { lot_tracked: true, item_name: `품목${i}`, quantity: 10 };
    }
    currentDb = createLotReadDb(seed).db;

    const res1 = await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1'));
    const data1 = await res1.json();
    expect(data1.items).toHaveLength(50);
    expect(data1.next_cursor).toBe('item_050');

    const res2 = await GET(new NextRequest(`http://localhost/api/inventory/lots?warehouseId=WH1&cursor=${data1.next_cursor}`));
    const data2 = await res2.json();
    expect(data2.items).toHaveLength(1);
    expect(data2.next_cursor).toBe(null);
  });

  it('itemId 지정·없는 품목 404·lot_tracked 아닌 품목 -> items: []', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/Inventory_Lists/WH1': { list_name: '창고' },
      'Companies/CC/Lists/WH1/Items/I_NOTRACK': { lot_tracked: false, item_name: '미추적' },
    });
    currentDb = testDb.db;

    // 없는 품목 404
    const res404 = await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&itemId=NONEXIST'));
    expect(res404.status).toBe(404);

    // lot_tracked 아닌 품목 -> 200 items: []
    const resNoTrack = await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&itemId=I_NOTRACK'));
    expect(resNoTrack.status).toBe(200);
    expect((await resNoTrack.json()).items).toEqual([]);
  });

  it('필터 6종 정상 작동', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/Inventory_Lists/WH1': { list_name: '창고' },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, item_name: '식품1', is_food: true, quantity: 10, lot_assigned_qty: 0, lot_legacy_open: 1 },
      'Companies/CC/InventoryLots/LEG1': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'LEGACY', is_open: true },
    });
    currentDb = testDb.db;

    for (const f of ['all', 'expiring30', 'expired', 'held', 'legacy', 'food_unconfirmed']) {
      const res = await GET(new NextRequest(`http://localhost/api/inventory/lots?warehouseId=WH1&filter=${f}`));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.filter).toBe(f);
    }
  });

  it('거부: 401·403·유효하지 않은 파라미터 400 (reads 0)', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/Inventory_Lists/WH1': { list_name: '창고' },
    });
    currentDb = testDb.db;

    // 401
    mockVerifyUser.mockResolvedValueOnce({ error: 'NO_TOKEN', status: 401 });
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1'))).status).toBe(401);

    // 403
    mockCheckViewPermission.mockResolvedValueOnce(false);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1'))).status).toBe(403);

    // 파라미터 오류 (reads 0)
    const initialReads = testDb.reads();
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots'))).status).toBe(400);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=a/b'))).status).toBe(400);
    expect((await GET(new NextRequest(`http://localhost/api/inventory/lots?warehouseId=${'a'.repeat(129)}`))).status).toBe(400);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&filter=ALL'))).status).toBe(400);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&cursor=a/b'))).status).toBe(400);
    expect(testDb.reads()).toBe(initialReads);
  });

  it('창고 없음 404 및 지점 격리 시 타 지점 창고 404', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: true },
      'Companies/CC/Inventory_Lists/WH_OTHER': { list_name: '타지점', branch_uid: 'OTHER_BRANCH' },
    });
    currentDb = testDb.db;
    mockVerifyUser.mockResolvedValue({
      uid: 'u_user',
      userData: { company_code: 'CC', role: 'member', branch_uid: 'MY_BRANCH' },
    });

    const resNone = await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH_NONEXIST'));
    expect(resNone.status).toBe(404);

    const resOther = await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH_OTHER'));
    expect(resOther.status).toBe(404);
  });

  it('부분 실패 시 500 및 오류 원문 비노출', async () => {
    const brokenDb = {
      collection: () => {
        throw new Error('INTERNAL_DB_SECRET_LEAK');
      },
    };
    currentDb = brokenDb;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('서버 오류가 발생했습니다.');
    expect(JSON.stringify(body)).not.toContain('INTERNAL_DB_SECRET_LEAK');
  });
});
