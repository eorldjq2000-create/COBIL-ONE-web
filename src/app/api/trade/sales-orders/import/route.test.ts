import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  previewSalesOrderImport: vi.fn(),
  commitSalesOrderImport: vi.fn(),
  createOrder: vi.fn(),
  validateSpreadsheetFile: vi.fn(),
  validateMagicBytes: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/services/sales.service', () => ({
  SalesService: { createOrder: mocks.createOrder },
}));
vi.mock('@/services/sales/salesOrderImport', () => ({
  previewSalesOrderImport: mocks.previewSalesOrderImport,
  commitSalesOrderImport: mocks.commitSalesOrderImport,
}));
vi.mock('@/lib/excelValidation', () => ({
  validateSpreadsheetFile: mocks.validateSpreadsheetFile,
  validateMagicBytes: mocks.validateMagicBytes,
  MAX_SHEETS: 5,
}));
vi.mock('exceljs', () => ({
  default: {
    Workbook: class {
      worksheets = [{ name: 'Sheet1', rowCount: 2, getRow: () => ({ cellCount: 1, eachCell: () => {} }) }];
      xlsx = { load: vi.fn().mockResolvedValue(undefined) };
    },
  },
}));
vi.mock('@/lib/excel/exceljsRead', () => ({
  worksheetToJson: vi.fn(() => [
    { 주문키: 'ORD-1', 거래처명: '거래처A', 납기일: '2026-10-20', 품목명: '품목1', 수량: 1, 단가: 100 },
  ]),
}));

import { POST } from './route';

describe('POST /api/trade/sales-orders/import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.validateSpreadsheetFile.mockReturnValue(null);
    mocks.validateMagicBytes.mockReturnValue(null);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.previewSalesOrderImport.mockResolvedValue({
      orders: [{ key: 'ORD-1', clientName: '거래처A', deliveryDate: '2026-10-20', itemCount: 1, total: 100 }],
      errors: [],
      okCount: 1,
      errorCount: 0,
    });
  });

  it('미인증 요청에 대해 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders/import', {
      method: 'POST',
      body: new FormData(),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('권한 없음 403 및 createOrder 0회 단언', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { role: 'staff', company_code: 'CC1' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const fd = new FormData();
    const file = new File(['mock'], 'test.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    fd.append('file', file);
    fd.append('mode', 'preview');

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders/import', {
      method: 'POST',
      body: fd,
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.createOrder).not.toHaveBeenCalled();
    expect(mocks.commitSalesOrderImport).not.toHaveBeenCalled();
  });

  it('.csv 파일 업로드 시 400 거절', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { role: 'admin', company_code: 'CC1' },
      status: 200,
    });

    const fd = new FormData();
    const file = new File(['key,name'], 'orders.csv', { type: 'text/csv' });
    fd.append('file', file);
    fd.append('mode', 'preview');

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders/import', {
      method: 'POST',
      body: fd,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_FILE_TYPE');
  });

  it('commit 모드에서 Idempotency-Key 헤더 누락 시 400 거절', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { role: 'admin', company_code: 'CC1' },
      status: 200,
    });

    const fd = new FormData();
    const file = new File(['fake-xlsx'], 'orders.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    fd.append('file', file);
    fd.append('mode', 'commit');

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders/import', {
      method: 'POST',
      body: fd,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_INPUT');
  });

  it('preview 200 정상 응답 형태 검증', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { role: 'admin', company_code: 'CC1' },
      status: 200,
    });

    const fd = new FormData();
    const file = new File(['fake-xlsx'], 'orders.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    fd.append('file', file);
    fd.append('mode', 'preview');

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders/import', {
      method: 'POST',
      body: fd,
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.okCount).toBe(1);
    expect(body.orders).toHaveLength(1);
    expect(body.orders[0].key).toBe('ORD-1');
  });
});
