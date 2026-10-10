import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';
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

import { GET as getList } from './route';
import { GET as getTrace } from './[lotId]/route';
import { GET as getByClient } from './by-client/route';

async function extractAllCellValues(res: Response): Promise<string> {
  const buf = await res.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(buf) as any);
  const cells: string[] = [];
  wb.eachSheet((ws) => {
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) {
          cells.push(String(cell.value));
        }
      });
    });
  });
  return cells.join(' ');
}

describe('route.xlsx.test — 목록·추적·역추적 엑셀', () => {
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

  it('목록·추적·역추적 각각 format=xlsx 200 + MIME + 파일 이름', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, item_name: '품목1', quantity: 10, lot_assigned_qty: 10 },
      'Companies/CC/InventoryLots/L1': {
        warehouse_id: 'WH1',
        inventory_item_id: 'I1',
        lot_scheme: 'V2',
        is_open: true,
        lot_number: 'LN1',
        lot_remaining_qty: 10,
        expiration_date: '2027-01-01',
      },
      'Companies/CC/LotMovements/M1': { client_id: 'CLI_A', client_name: '거래처A', type: 'OUT', lot_id: 'L1', lot_number: 'LN1', qty: 5, at: new Date() },
    });
    currentDb = testDb.db;

    // 목록
    const resList = await getList(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&format=xlsx'));
    expect(resList.status).toBe(200);
    expect(resList.headers.get('Content-Type')).toContain('spreadsheetml');
    expect(resList.headers.get('Content-Disposition')).toMatch(/attachment; filename="lot-list-\d{8}\.xlsx"/);

    // 추적
    const resTrace = await getTrace(new NextRequest('http://localhost/api/inventory/lots/L1?format=xlsx'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect(resTrace.status).toBe(200);
    expect(resTrace.headers.get('Content-Type')).toContain('spreadsheetml');
    expect(resTrace.headers.get('Content-Disposition')).toMatch(/attachment; filename="lot-trace-\d{8}\.xlsx"/);

    // 역추적
    const resByClient = await getByClient(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A&format=xlsx'));
    expect(resByClient.status).toBe(200);
    expect(resByClient.headers.get('Content-Type')).toContain('spreadsheetml');
    expect(resByClient.headers.get('Content-Disposition')).toMatch(/attachment; filename="lot-by-client-\d{8}\.xlsx"/);
  });

  it('추적을 S 없는 사용자로 받은 엑셀의 모든 시트 모든 셀을 이어 붙인 문자열에 실제 client_id 전체·실제 이름이 없음, S 있으면 있음', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/InventoryLots/L1': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_number: 'LN1' },
      'Companies/CC/LotMovements/M1': { lot_id: 'L1', type: 'OUT', qty: 10, client_id: 'SECRET_CLIENT_ID_999', client_name: 'SECRET_CLIENT_NAME_999', at: new Date() },
    });
    currentDb = testDb.db;

    // S 없음
    mockCheckViewPermission.mockImplementation(async (_uid, _cc, key) => {
      if (key === 'canViewWarehouse') return true;
      if (key === 'canViewSales') return false;
      return false;
    });

    const resNoSales = await getTrace(new NextRequest('http://localhost/api/inventory/lots/L1?format=xlsx'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect(resNoSales.status).toBe(200);
    const textNoSales = await extractAllCellValues(resNoSales);
    expect(textNoSales).not.toContain('SECRET_CLIENT_ID_999');
    expect(textNoSales).not.toContain('SECRET_CLIENT_NAME_999');
    expect(textNoSales).toContain('거래처 ●●●');

    // S 있음
    mockCheckViewPermission.mockImplementation(async () => true);
    const resWithSales = await getTrace(new NextRequest('http://localhost/api/inventory/lots/L1?format=xlsx'), { params: Promise.resolve({ lotId: 'L1' }) });
    expect(resWithSales.status).toBe(200);
    const textWithSales = await extractAllCellValues(resWithSales);
    expect(textWithSales).toContain('SECRET_CLIENT_NAME_999');
  });

  it('6번째 요청 429(속도 제한 목 호출 횟수 단언)·JSON 요청은 속도 제한 목 0회 호출', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH1': { list_name: '중앙창고', branch_uid: null },
      'Companies/CC/Lists/WH1/Items/I1': { lot_tracked: true, quantity: 10, lot_assigned_qty: 10 },
      'Companies/CC/InventoryLots/L1': { warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_number: 'LN1' },
      'Companies/CC/LotMovements/M1': { client_id: 'CLI_A', type: 'OUT', lot_id: 'L1', at: new Date() },
    });
    currentDb = testDb.db;

    let rateLimitCalls = 0;
    mockCheckRateLimit.mockImplementation(async () => {
      rateLimitCalls++;
      return rateLimitCalls > 5 ? { success: false, limit: 5, remaining: 0, reset: 0 } : { success: true, limit: 5, remaining: 5 - rateLimitCalls, reset: 0 };
    });

    for (let i = 1; i <= 5; i++) {
      expect((await getList(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&format=xlsx'))).status).toBe(200);
    }
    const res429 = await getList(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1&format=xlsx'));
    expect(res429.status).toBe(429);
    expect(rateLimitCalls).toBe(6);

    mockCheckRateLimit.mockClear();
    await getList(new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1'));
    await getTrace(new NextRequest('http://localhost/api/inventory/lots/L1'), { params: Promise.resolve({ lotId: 'L1' }) });
    await getByClient(new NextRequest('http://localhost/api/inventory/lots/by-client?clientId=CLI_A'));
    expect(mockCheckRateLimit).toHaveBeenCalledTimes(0);
  });
});
