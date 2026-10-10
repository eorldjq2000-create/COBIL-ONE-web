import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { GET as getFreight } from './route';
import { GET as getSummary } from './summary/route';
import { PATCH as patchCost } from './[costId]/route';
import { PUT as putParcel } from './parcel/[shipmentId]/route';
import { POST as postClose } from './close/route';
import { DELETE as deleteClose } from './close/[month]/route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  requireWarehouseWrite: vi.fn(),
  listFreight: vi.fn(),
  loadMonthCosts: vi.fn(),
  buildFreightWorkbook: vi.fn(),
  updateFreightCost: vi.fn(),
  putParcelFreight: vi.fn(),
  closeFreightMonth: vi.fn(),
  reopenFreightMonth: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/dispatch/requireWarehouseWrite', () => ({ requireWarehouseWrite: mocks.requireWarehouseWrite }));
vi.mock('@/services/logistics/freightLedgerRead', () => ({ listFreight: mocks.listFreight, loadMonthCosts: mocks.loadMonthCosts }));
vi.mock('@/services/logistics/freightXlsx', () => ({ buildFreightWorkbook: mocks.buildFreightWorkbook }));
vi.mock('@/services/logistics/freightLedgerWrite', () => ({ updateFreightCost: mocks.updateFreightCost, putParcelFreight: mocks.putParcelFreight }));
vi.mock('@/services/logistics/freightClose', () => ({ closeFreightMonth: mocks.closeFreightMonth, reopenFreightMonth: mocks.reopenFreightMonth }));

describe('freight routes (DSP-I1a & DSP-I1b)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.requireWarehouseWrite.mockResolvedValue(null);
  });

  const authUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' } };

  describe('GET /api/logistics/freight', () => {
    it('returns 401 when not authenticated and calls 0 service functions', async () => {
      mocks.verifyUser.mockResolvedValue({ error: '인증 필요', status: 401 });
      const req = new NextRequest('http://localhost/api/logistics/freight?month=2026-10&type=HIRED');
      const res = await getFreight(req);
      expect(res.status).toBe(401);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(mocks.listFreight).not.toHaveBeenCalled();
    });

    it('returns 403 when lacking canViewWarehouse permission', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      mocks.checkViewPermission.mockResolvedValue(false);
      const req = new NextRequest('http://localhost/api/logistics/freight?month=2026-10&type=HIRED');
      const res = await getFreight(req);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(mocks.listFreight).not.toHaveBeenCalled();
    });

    it('calls listFreight with cc from userData, ignoring query cc', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      mocks.listFreight.mockResolvedValue({ month: '2026-10', type: 'HIRED', rows: [] });
      const req = new NextRequest('http://localhost/api/logistics/freight?month=2026-10&type=HIRED&cc=ATTACKER_CC');
      const res = await getFreight(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(mocks.listFreight).toHaveBeenCalledWith(
        expect.anything(),
        'COMP_A',
        { month: '2026-10', type: 'HIRED' },
        { uid: 'u1', userData: authUser.userData }
      );
    });

    it('propagates 4xx service errors and masks unexpected 500 errors', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      const err400: any = new Error('달 형식이 올바르지 않습니다.');
      err400.status = 400;
      err400.code = 'INVALID_MONTH';
      mocks.listFreight.mockRejectedValue(err400);

      const req = new NextRequest('http://localhost/api/logistics/freight?month=bad&type=HIRED');
      const res = await getFreight(req);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: '달 형식이 올바르지 않습니다.', code: 'INVALID_MONTH' });

      // 500 error
      mocks.listFreight.mockRejectedValue(new Error('Sensitive SQL / DB Trace'));
      const res500 = await getFreight(req);
      expect(res500.status).toBe(500);
      const body500 = await res500.json();
      expect(body500.error).toBe('운임 장부 조회에 실패했습니다.');
      expect(JSON.stringify(body500)).not.toContain('Sensitive SQL');
    });
  });

  describe('GET /api/logistics/freight/summary', () => {
    it('returns 400 when month parameter is missing or invalid', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      const req = new NextRequest('http://localhost/api/logistics/freight/summary');
      const res = await getSummary(req);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: '달 형식이 올바르지 않습니다 (YYYY-MM).',
        code: 'INVALID_MONTH',
      });
      expect(mocks.loadMonthCosts).not.toHaveBeenCalled();
    });

    it('returns JSON summary by default', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      mocks.loadMonthCosts.mockResolvedValue({
        closed: null,
        costs: [{ type: 'HIRED', vendor_name: 'A', amount: 1000, billed_amount: 1100, confirmed: true }],
        truncated: false,
      });

      const req = new NextRequest('http://localhost/api/logistics/freight/summary?month=2026-10');
      const res = await getSummary(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = await res.json();
      expect(body.month).toBe('2026-10');
      expect(body.rows).toHaveLength(1);
      expect(body.total.diff).toBe(100);
    });

    it('returns XLSX file download with proper Content-Type and Content-Disposition headers', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      mocks.loadMonthCosts.mockResolvedValue({
        closed: null,
        costs: [],
        truncated: false,
      });
      mocks.buildFreightWorkbook.mockResolvedValue(Buffer.from('fake-xlsx-content'));

      const req = new NextRequest('http://localhost/api/logistics/freight/summary?month=2026-10&format=xlsx');
      const res = await getSummary(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(res.headers.get('Content-Type')).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="freight-202610.xlsx"');
      expect(await res.text()).toBe('fake-xlsx-content');
    });
  });

  describe('DSP-I1b routes (PATCH, PUT, POST close, DELETE close)', () => {
    it('인증/권한 실패 시 401/403 및 서비스 호출 0', async () => {
      mocks.verifyUser.mockResolvedValue({ error: '인증 필요', status: 401 });
      const res1 = await patchCost(new NextRequest('http://localhost/api/logistics/freight/SHEET_1', { method: 'PATCH' }), { params: Promise.resolve({ costId: 'SHEET_1' }) });
      expect(res1.status).toBe(401);
      expect(mocks.updateFreightCost).not.toHaveBeenCalled();

      mocks.verifyUser.mockResolvedValue(authUser);
      mocks.requireWarehouseWrite.mockResolvedValue(NextResponse.json({ error: '권한 부족' }, { status: 403 }));
      const res2 = await putParcel(new NextRequest('http://localhost/api/logistics/freight/parcel/sh1', { method: 'PUT' }), { params: Promise.resolve({ shipmentId: 'sh1' }) });
      expect(res2.status).toBe(403);
      expect(mocks.putParcelFreight).not.toHaveBeenCalled();

      mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_A', role: 'user' } });
      const res3 = await postClose(new NextRequest('http://localhost/api/logistics/freight/close', { method: 'POST' }));
      expect(res3.status).toBe(403);
      expect(mocks.closeFreightMonth).not.toHaveBeenCalled();
    });

    it('정상 전달(userData.company_code 사용) 및 4xx/500 전파', async () => {
      mocks.verifyUser.mockResolvedValue(authUser);
      mocks.updateFreightCost.mockResolvedValue({ ok: true });
      mocks.putParcelFreight.mockResolvedValue({ ok: true });
      mocks.closeFreightMonth.mockResolvedValue({ closed: true });
      mocks.reopenFreightMonth.mockResolvedValue({ reopened: true });

      const resPatch = await patchCost(new NextRequest('http://localhost/api/logistics/freight/SHEET_1?cc=OTHER', { method: 'PATCH', body: '{"amount":100}' }), { params: Promise.resolve({ costId: 'SHEET_1' }) });
      expect(resPatch.status).toBe(200);
      expect(mocks.updateFreightCost).toHaveBeenCalledWith(expect.anything(), 'COMP_A', 'SHEET_1', { amount: 100 }, expect.anything());

      const resPut = await putParcel(new NextRequest('http://localhost/api/logistics/freight/parcel/sh1', { method: 'PUT', body: '{"amount":200}' }), { params: Promise.resolve({ shipmentId: 'sh1' }) });
      expect(resPut.status).toBe(200);

      const resClose = await postClose(new NextRequest('http://localhost/api/logistics/freight/close', { method: 'POST', body: '{"month":"2026-10"}' }));
      expect(resClose.status).toBe(200);

      const resReopen = await deleteClose(new NextRequest('http://localhost/api/logistics/freight/close/2026-10', { method: 'DELETE', body: '{"reason":"사유"}' }), { params: Promise.resolve({ month: '2026-10' }) });
      expect(resReopen.status).toBe(200);

      mocks.updateFreightCost.mockRejectedValue(Object.assign(new Error('잘못된 ID'), { status: 400, code: 'INVALID_ID' }));
      const resBad = await patchCost(new NextRequest('http://localhost/api/logistics/freight/bad', { method: 'PATCH' }), { params: Promise.resolve({ costId: 'bad' }) });
      expect(resBad.status).toBe(400);

      mocks.updateFreightCost.mockRejectedValue(new Error('비밀 DB 에러'));
      const res500 = await patchCost(new NextRequest('http://localhost/api/logistics/freight/SHEET_1', { method: 'PATCH' }), { params: Promise.resolve({ costId: 'SHEET_1' }) });
      expect(res500.status).toBe(500);
      expect(await res500.text()).not.toContain('비밀 DB 에러');
    });
  });
});
