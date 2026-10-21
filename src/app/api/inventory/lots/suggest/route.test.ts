import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createLotReadDb } from '@/lib/inventory/lots/lotReadTestDb';
import { kstDateStringAfterDays } from '@/lib/kst';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

const mockReadBranchSwitch = vi.fn();
vi.mock('@/lib/branch/serverScope', async () => {
  const actual = await vi.importActual<any>('@/lib/branch/serverScope');
  return {
    ...actual,
    readBranchSwitch: (...args: any[]) => mockReadBranchSwitch(...args),
  };
});

let currentDb: any = null;
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => currentDb,
}));

import { GET } from './route';

describe('GET /api/inventory/lots/suggest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyUser.mockResolvedValue({
      uid: 'u_user',
      userData: { company_code: 'CC', role: 'admin' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
    mockReadBranchSwitch.mockResolvedValue(false);
  });

  it('정상 FEFO(기한 빠른 순·부족분 shortage)', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, item_name: '공산품', quantity: 100, lot_assigned_qty: 30 },
      'Companies/CC/InventoryLots/L1': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_number: 'LN1', lot_remaining_qty: 10, expiration_date: kstDateStringAfterDays(5) },
      'Companies/CC/InventoryLots/L2': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_number: 'LN2', lot_remaining_qty: 20, expiration_date: kstDateStringAfterDays(10) },
    });
    currentDb = testDb.db;

    // 25개 요청 -> L1 10개, L2 15개, shortage 0
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=25'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.not_tracked).toBe(false);
    expect(data.shortage).toBe(0);
    expect(data.picks).toHaveLength(2);
    expect(data.picks[0]).toMatchObject({ lot_number: 'LN1', qty: 10 });
    expect(data.picks[1]).toMatchObject({ lot_number: 'LN2', qty: 15 });
    // 40개 요청 -> shortage 10
    const resShortage = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=40'));
    expect((await resShortage.json()).shortage).toBe(10);
  });

  it('LOT 관리 아님 → {picks: [], not_tracked: true}', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I_NO_LOT': { lot_tracked: false, lot_assigned_qty: 0, is_food: false, quantity: 50 },
    });
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I_NO_LOT&qty=10'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ picks: [], not_tracked: true });
  });

  it('식품 → unassigned_sellable:false 와 옛 LOT 수 legacy_open', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I_FOOD': { lot_tracked: true, is_food: true, quantity: 100, lot_assigned_qty: 50, lot_legacy_open: 5 },
    });
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I_FOOD&qty=10'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.is_food).toBe(true);
    expect(data.unassigned_sellable).toBe(false);
    expect(data.legacy_open).toBe(5);
  });

  it('정책 BLOCK → 비식품 unassigned_sellable:false', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/config/warehouse': { lot_policy: 'BLOCK' },
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I_NON_FOOD': { lot_tracked: true, is_food: false, quantity: 100, lot_assigned_qty: 50 },
    });
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I_NON_FOOD&qty=10'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.policy).toBe('BLOCK');
    expect(data.unassigned_sellable).toBe(false);
  });

  it('보류·검사 대기·만료 LOT 이 blocked_lots 에 이유와 함께', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, quantity: 100, lot_assigned_qty: 30 },
      'Companies/CC/InventoryLots/L_HELD': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_number: 'LN_HELD', lot_remaining_qty: 10, quality_status: 'HELD' },
      'Companies/CC/InventoryLots/L_INSP': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_number: 'LN_INSP', lot_remaining_qty: 10, quality_status: 'PENDING_INSPECTION' },
      'Companies/CC/InventoryLots/L_EXP': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_number: 'LN_EXP', lot_remaining_qty: 10, expiration_date: '2020-01-01' },
    });
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=10'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.blocked_lots).toEqual(expect.arrayContaining([
      { lot_number: 'LN_HELD', reason: 'HELD' },
      { lot_number: 'LN_INSP', reason: 'INSPECTION' },
      { lot_number: 'LN_EXP', reason: 'EXPIRED' },
    ]));
  });

  it('식품 + 기한 없는 LOT → EXPIRED', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I_FOOD': { lot_tracked: true, is_food: true, quantity: 100, lot_assigned_qty: 10 },
      'Companies/CC/InventoryLots/L_NO_EXP': { warehouse_id: 'WH1', inventory_item_id: 'I_FOOD', lot_scheme: 'V2', is_open: true, lot_number: 'LN_NO_EXP', lot_remaining_qty: 10, expiration_date: null },
    });
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I_FOOD&qty=5'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.blocked_lots).toContainEqual({ lot_number: 'LN_NO_EXP', reason: 'EXPIRED' });
  });

  it('qty 경계 — 1·999999999 통과, 0·1000000000·1.5·-1·abc·01·빈 문자열 거부(400, reads() 0)', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, quantity: 100, lot_assigned_qty: 10 },
    });
    currentDb = testDb.db;
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=1'))).status).toBe(200);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=999999999'))).status).toBe(200);

    const initialReads = testDb.reads();
    const badQtys = ['0', '1000000000', '1.5', '-1', 'abc', '01', ''];
    for (const q of badQtys) {
      const res = await GET(new NextRequest(`http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=${q}`));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_REQUEST');
    }
    expect(testDb.reads()).toBe(initialReads);
  });

  it('counter_mismatch(Σ≠카운터)·열린 LOT 200 초과(lots_truncated)', async () => {
    const seed: Record<string, any> = {
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, quantity: 500, lot_assigned_qty: 300 },
    };
    for (let i = 1; i <= 201; i++) {
      seed[`Companies/CC/InventoryLots/LOT_${i}`] = { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_number: `LN_${i}`, lot_remaining_qty: 1 };
    }
    const testDb = createLotReadDb(seed);
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=10'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.lots_truncated).toBe(true);
  });

  it('창고·품목 없음 404', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
    });
    currentDb = testDb.db;
    const resWh = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH_NONE&itemId=I1&qty=10'));
    expect(resWh.status).toBe(404);
    expect((await resWh.json()).error).toBe('WAREHOUSE_NOT_FOUND');

    const resItem = await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I_NONE&qty=10'));
    expect(resItem.status).toBe(404);
    expect((await resItem.json()).error).toBe('ITEM_NOT_FOUND');
  });

  it('401·403 reads() 0', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;
    mockVerifyUser.mockResolvedValueOnce({ error: 'TOKEN_EXPIRED', status: 401 });
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=10'))).status).toBe(401);
    expect(testDb.reads()).toBe(0);

    mockCheckViewPermission.mockResolvedValueOnce(false);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/suggest?warehouseId=WH1&itemId=I1&qty=10'))).status).toBe(403);
    expect(testDb.reads()).toBe(0);
  });
});
