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

describe('GET /api/inventory/lots/[lotId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyUser.mockResolvedValue({
      uid: 'u_admin',
      userData: { company_code: 'CC', role: 'admin' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
  });

  it('정상 추적: 입고·출고·AUTO_OUT·보류 순서와 값', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/LOT_V2_1': {
        lot_number: 'LN-V2-01', item_name: '상품V2', warehouse_id: 'WH1', inventory_item_id: 'I1',
        lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 5, received_at: 1000,
      },
      'Companies/CC/LotMovements/M1': { lot_id: 'LOT_V2_1', type: 'IN', qty: 50, at: 1000 },
      'Companies/CC/LotMovements/M2': { lot_id: 'LOT_V2_1', type: 'OUT', qty: 15, client_id: 'C_12345678', client_name: '거래처A', at: 1500 },
      'Companies/CC/LotMovements/AO1': {
        type: 'AUTO_OUT', warehouse_id: 'WH1', inventory_item_id: 'I1', at: 1800,
        consumes: [{ lot_id: 'LOT_V2_1', qty: 5 }],
      },
      'Companies/CC/InventoryLots/LOT_V2_1/holds/H1': { hold_number: 'H-01', hold_qty: 5, reason: '품질확인' },
    });
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/LOT_V2_1'), { params: Promise.resolve({ lotId: 'LOT_V2_1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.lot.lot_number).toBe('LN-V2-01');
    expect(data.lot.remaining).toBe(30);
    expect(data.timeline).toHaveLength(3);
    expect(data.timeline.map((r: any) => r.type)).toEqual(['IN', 'OUT', 'AUTO_OUT']);
    expect(data.clients).toHaveLength(1);
    expect(data.clients[0].client_id).toBe('C_12345678');
    expect(data.holds).toHaveLength(1);
  });

  it('옛 LOT: 이력 빈 배열, holds 있음, LotMovements 조회 없음', async () => {
    let movementsCalled = false;
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/LOT_LEGACY_1': {
        lot_number: 'LN-OLD', lot_scheme: 'LEGACY', warehouse_id: 'WH1', inventory_item_id: 'I1',
      },
      'Companies/CC/InventoryLots/LOT_LEGACY_1/holds/H1': { hold_number: 'H-LEG', hold_qty: 1 },
    });
    const originalCollection = testDb.db.collection;
    testDb.db.collection = (name: string) => {
      if (name === 'LotMovements') movementsCalled = true;
      return originalCollection(name);
    };
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/LOT_LEGACY_1'), { params: Promise.resolve({ lotId: 'LOT_LEGACY_1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.lot.lot_scheme).toBe('LEGACY');
    expect(data.timeline).toEqual([]);
    expect(data.holds).toHaveLength(1);
    expect(movementsCalled).toBe(false);
  });

  it('404: 존재하지 않는 LOT 또는 지점 격리 시 타 지점 LOT', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: true },
      'Companies/CC/InventoryLots/LOT_OTHER': { lot_number: 'LN-OTHER', branch_uid: 'BRANCH_B', lot_scheme: 'V2' },
    });
    currentDb = testDb.db;
    mockVerifyUser.mockResolvedValue({ uid: 'u_user', userData: { company_code: 'CC', role: 'member', branch_uid: 'BRANCH_A' } });

    const resNone = await GET(new NextRequest('http://localhost/api/inventory/lots/LOT_NOT_FOUND'), { params: Promise.resolve({ lotId: 'LOT_NOT_FOUND' }) });
    expect(resNone.status).toBe(404);

    const resOther = await GET(new NextRequest('http://localhost/api/inventory/lots/LOT_OTHER'), { params: Promise.resolve({ lotId: 'LOT_OTHER' }) });
    expect(resOther.status).toBe(404);
  });

  it('lotId 가 LOT/1·65자·빈 값 -> 400 (reads 0)', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': { lot_number: 'LN' },
    });
    currentDb = testDb.db;
    const initialReads = testDb.reads();

    const resSlash = await GET(new NextRequest('http://localhost/api/inventory/lots/LOT/1'), { params: Promise.resolve({ lotId: 'LOT/1' }) });
    expect(resSlash.status).toBe(400);

    const res65 = await GET(new NextRequest('http://localhost/api/inventory/lots/' + 'a'.repeat(65)), { params: Promise.resolve({ lotId: 'a'.repeat(65) }) });
    expect(res65.status).toBe(400);

    const resEmpty = await GET(new NextRequest('http://localhost/api/inventory/lots/'), { params: Promise.resolve({ lotId: '' }) });
    expect(resEmpty.status).toBe(400);
    expect(testDb.reads()).toBe(initialReads);
  });

  it('이력 500/501건 -> truncated.movements false/true', async () => {
    const seed500: Record<string, any> = {
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': { lot_scheme: 'V2', warehouse_id: 'WH1', inventory_item_id: 'I1' },
    };
    for (let i = 1; i <= 500; i++) {
      seed500[`Companies/CC/LotMovements/M_${i}`] = { lot_id: 'L1', type: 'IN' };
    }
    currentDb = createLotReadDb(seed500).db;
    const res500 = await GET(new NextRequest('http://localhost/api/inventory/lots/L1'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect((await res500.json()).truncated.movements).toBe(false);

    seed500['Companies/CC/LotMovements/M_501'] = { lot_id: 'L1', type: 'IN' };
    currentDb = createLotReadDb(seed500).db;
    const res501 = await GET(new NextRequest('http://localhost/api/inventory/lots/L1'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect((await res501.json()).truncated.movements).toBe(true);
  });

  it('401·403 시 reads() 0', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
      'Companies/CC/InventoryLots/L1': { lot_scheme: 'V2' },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValueOnce({ error: 'TOKEN_INVALID', status: 401 });
    const res401 = await GET(new NextRequest('http://localhost/api/inventory/lots/L1'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect(res401.status).toBe(401);
    expect(testDb.reads()).toBe(0);

    mockCheckViewPermission.mockResolvedValueOnce(false);
    const res403 = await GET(new NextRequest('http://localhost/api/inventory/lots/L1'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect(res403.status).toBe(403);
    expect(testDb.reads()).toBe(0);
  });
});
