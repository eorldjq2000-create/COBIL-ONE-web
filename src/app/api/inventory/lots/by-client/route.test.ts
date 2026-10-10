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

const mockCheckRateLimit = vi.fn();
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: (...args: any[]) => mockCheckRateLimit(...args),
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

describe('GET /api/inventory/lots/by-client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyUser.mockResolvedValue({
      uid: 'u_user',
      userData: { company_code: 'CC', role: 'admin' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
    mockReadBranchSwitch.mockResolvedValue(false);
    mockCheckRateLimit.mockResolvedValue({ success: true, limit: 5, remaining: 4, reset: 0 });
  });

  it('정상(거래처 A 의 OUT 2건·RETRO_OUT 1건·미지정 1건, 거래처 B 의 이동은 안 나옴, 만료일 채워짐)', async () => {
    const now = Date.now();
    const testDb = createLotReadDb({
      'Companies/CC/LotMovements/M1': { client_id: 'CLI_A', client_name: '고객사A', type: 'OUT', lot_id: 'LOT_1', lot_number: 'LN1', qty: 10, shipment_no: 'SH-01', shipped_date: '2026-10-01', at: new Date(now - 1000) },
      'Companies/CC/LotMovements/M2': { client_id: 'CLI_A', client_name: '고객사A', type: 'OUT', lot_id: 'LOT_2', lot_number: 'LN2', qty: 20, shipment_no: 'SH-02', shipped_date: '2026-10-02', at: new Date(now - 2000) },
      'Companies/CC/LotMovements/M3': { client_id: 'CLI_A', client_name: '고객사A', type: 'RETRO_OUT', lot_id: 'LOT_3', lot_number: 'LN3', qty: 5, shipment_no: 'SH-03', shipped_date: '2026-10-03', at: new Date(now - 3000) },
      'Companies/CC/LotMovements/M4': { client_id: 'CLI_A', client_name: '고객사A', type: 'OUT_UNASSIGNED', qty: 15, open_qty: 4, unresolved: true, shipment_no: 'SH-04', shipped_date: '2026-10-04', at: new Date(now - 4000) },
      'Companies/CC/LotMovements/M_OTHER': { client_id: 'CLI_B', client_name: '고객사B', type: 'OUT', lot_id: 'LOT_B', qty: 50, at: new Date(now - 500) },
      'Companies/CC/InventoryLots/LOT_1': { expiration_date: '2027-01-01' },
      'Companies/CC/InventoryLots/LOT_2': { expiration_date: '2027-02-01' },
      'Companies/CC/InventoryLots/LOT_3': { expiration_date: '2027-03-01' },
    });
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.client.client_id).toBe('CLI_A');
    expect(data.client.client_name).toBe('고객사A');
    expect(data.rows).toHaveLength(3);
    expect(data.rows.map((r: any) => r.id)).toEqual(['M1', 'M2', 'M3']);
    expect(data.rows[0].expiration_date).toBe('2027-01-01');
    expect(data.rows[1].expiration_date).toBe('2027-02-01');
    expect(data.rows[2].expiration_date).toBe('2027-03-01');
    expect(data.unassigned).toHaveLength(1);
    expect(data.unassigned[0].id).toBe('M4');
    expect(data.unassigned[0].open_qty).toBe(4);
    expect(data.unassigned[0].unresolved).toBe(true);
  });

  it('S 없음 → 403 이고 reads() 0', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;
    mockCheckViewPermission.mockImplementation(async (_uid, _cc, key) => (key === 'canViewWarehouse'));

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('SALES_VIEW_REQUIRED');
    expect(testDb.reads()).toBe(0);
  });

  it('clientId 빈 값·a/b·129자·한글 → 400(reads() 0)', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;
    const initialReads = testDb.reads();

    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId='))).status).toBe(400);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=a/b'))).status).toBe(400);
    expect((await GET(new NextRequest(`http://localhost/api/inventory/lots/by-client?clientId=${'a'.repeat(129)}`))).status).toBe(400);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=거래처'))).status).toBe(400);
    expect(testDb.reads()).toBe(initialReads);
  });

  it('기간: 기본 365일·from>to 400·2026-02-30 400', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;

    const resFromTo = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A&from=2026-10-10&to=2026-10-09'));
    expect(resFromTo.status).toBe(400);
    expect((await resFromTo.json()).error).toBe('INVALID_RANGE');

    const resInvalid = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A&from=2026-02-30&to=2026-03-01'));
    expect(resInvalid.status).toBe(400);
    expect((await resInvalid.json()).error).toBe('INVALID_RANGE');

    const resDef = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'));
    expect(resDef.status).toBe(200);
    const data = await resDef.json();
    expect(data.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('지점 격리', async () => {
    const now = Date.now();
    const testDb = createLotReadDb({
      'Companies/CC/LotMovements/M_MY': { client_id: 'CLI_A', type: 'OUT', lot_id: 'L1', branch_uid: 'BRANCH_1', at: new Date(now - 1000) },
      'Companies/CC/LotMovements/M_OTHER': { client_id: 'CLI_A', type: 'OUT', lot_id: 'L2', branch_uid: 'BRANCH_2', at: new Date(now - 2000) },
      'Companies/CC/InventoryLots/L1': { expiration_date: null },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValue({
      uid: 'u_member',
      userData: { company_code: 'CC', role: 'member', branch_uid: 'BRANCH_1' },
    });
    mockReadBranchSwitch.mockResolvedValue(true);

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0].id).toBe('M_MY');
  });

  it('501건 → truncated:true 이고 rows 500', async () => {
    const seed: Record<string, any> = {};
    const baseTime = Date.now() - 600000;
    for (let i = 1; i <= 501; i++) {
      seed[`Companies/CC/LotMovements/M_${i}`] = { client_id: 'CLI_A', type: 'OUT', lot_id: `LOT_${i}`, at: new Date(baseTime + i * 1000) };
      seed[`Companies/CC/InventoryLots/LOT_${i}`] = { expiration_date: '2027-01-01' };
    }
    const testDb = createLotReadDb(seed);
    currentDb = testDb.db;

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.truncated).toBe(true);
    expect(data.rows).toHaveLength(500);
  });

  it('401·403(창고 권한) reads() 0', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValueOnce({ error: 'TOKEN_EXPIRED', status: 401 });
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'))).status).toBe(401);
    expect(testDb.reads()).toBe(0);

    mockCheckViewPermission.mockResolvedValueOnce(false);
    expect((await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'))).status).toBe(403);
    expect(testDb.reads()).toBe(0);
  });

  it('format=xlsx 가 200 + 속도 제한 목이 실패면 429 이고 reads() 0', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;

    const resOk = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A&format=xlsx'));
    expect(resOk.status).toBe(200);
    expect(resOk.headers.get('Content-Type')).toContain('spreadsheetml');

    mockCheckRateLimit.mockResolvedValueOnce({ success: false });
    const initialReads = testDb.reads();
    const res429 = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A&format=xlsx'));
    expect(res429.status).toBe(429);
    expect((await res429.json()).error).toBe('RATE_LIMITED');
    expect(testDb.reads()).toBe(initialReads);
  });

  it('format=csv 400', async () => {
    const testDb = createLotReadDb({});
    currentDb = testDb.db;
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A&format=csv'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('INVALID_FORMAT');
  });
});
