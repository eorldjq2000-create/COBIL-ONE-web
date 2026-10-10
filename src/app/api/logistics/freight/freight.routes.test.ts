import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getFreight } from './route';
import { GET as getSummary } from './summary/route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  listFreight: vi.fn(),
  loadMonthCosts: vi.fn(),
  buildFreightWorkbook: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/services/logistics/freightLedgerRead', () => ({
  listFreight: mocks.listFreight,
  loadMonthCosts: mocks.loadMonthCosts,
}));
vi.mock('@/services/logistics/freightXlsx', () => ({
  buildFreightWorkbook: mocks.buildFreightWorkbook,
}));

describe('freight routes (DSP-I1a)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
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
});
