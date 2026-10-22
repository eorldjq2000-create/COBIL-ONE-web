import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';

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
  return { ...actual, readBranchSwitch: (...args: any[]) => mockReadBranchSwitch(...args) };
});

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({}),
  admin: { firestore: () => ({}) },
}));

vi.mock('@/services/inventory/lotReport', () => ({
  buildLotReport: vi.fn(),
}));

import { GET } from './route';
import { buildLotReport } from '@/services/inventory/lotReport';

describe('GET /api/inventory/lots/report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'CC', role: 'admin' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
    mockReadBranchSwitch.mockResolvedValue(false);
    mockCheckRateLimit.mockResolvedValue({ success: true, limit: 5, remaining: 4, reset: 0 });
  });

  it('401 Unauthorized', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: 'TOKEN_EXPIRED', status: 401 });
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/report'));
    expect(res.status).toBe(401);
  });

  it('403 Forbidden (창고 권한 없음)', async () => {
    mockCheckViewPermission.mockResolvedValueOnce(false);
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/report'));
    expect(res.status).toBe(403);
  });

  it('format=csv 400 INVALID_FORMAT', async () => {
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/report?format=csv'));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_FORMAT');
  });

  it('format=xlsx 가 5회 뒤 429 RATE_LIMITED', async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ success: false });
    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/report?format=xlsx'));
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.error).toBe('RATE_LIMITED');
  });

  it('정상 JSON 응답', async () => {
    const mockReport = {
      month: '2026-10',
      assigned_qty: 80,
      unassigned_qty: 20,
      lot_out_qty: 100,
      ratio: 0.2,
      unresolved_qty: 5,
      retro_qty: 3,
      unknown_closed_qty: 1,
      auto_out_qty: 10,
      auto_out_unconfirmed: 2,
      by_item: [],
      by_user: [],
      prev_month_ratio: 0.15,
      truncated_types: [],
    };
    vi.mocked(buildLotReport).mockResolvedValueOnce(mockReport as any);

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/report?month=2026-10'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.month).toBe('2026-10');
    expect(json.ratio).toBe(0.2);
  });

  it('format=xlsx 응답 헤더 및 시트 3개 검증', async () => {
    const mockReport = {
      month: '2026-10',
      assigned_qty: 80,
      unassigned_qty: 20,
      ratio: 0.2,
      unresolved_qty: 5,
      retro_qty: 3,
      unknown_closed_qty: 1,
      auto_out_qty: 10,
      auto_out_unconfirmed: 2,
      prev_month_ratio: 0.15,
      by_item: [{ item_name: '테스트품목', unassigned_qty: 20, unresolved_qty: 5, count: 2 }],
      by_user: [{ user_name: '관리자', unassigned_qty: 20, count: 2 }],
      truncated_types: [],
    };
    vi.mocked(buildLotReport).mockResolvedValueOnce(mockReport as any);

    const res = await GET(new NextRequest('http://localhost/api/inventory/lots/report?month=2026-10&format=xlsx'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('spreadsheetml');
    expect(res.headers.get('Content-Disposition')).toContain('lot-report-');

    const arrayBuffer = await res.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(arrayBuffer) as any);
    expect(wb.worksheets.map(w => w.name)).toEqual(['요약', '품목별', '담당자별']);
  });
});
