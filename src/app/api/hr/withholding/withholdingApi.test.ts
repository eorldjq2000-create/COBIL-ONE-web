import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getWithholding } from './[yearMonth]/route';
import { POST as postFinalize } from './[yearMonth]/finalize/route';
import { GET as getExport } from './[yearMonth]/export/route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getWithholdingData: vi.fn(),
  finalizeWithholdingReport: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/services/hr/withholding/withholdingService', () => ({
  getWithholdingData: mocks.getWithholdingData,
  finalizeWithholdingReport: mocks.finalizeWithholdingReport,
}));

describe('Withholding API Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      error: null,
      uid: 'hr-admin',
      userData: { company_code: 'COMP_TEST', user_name: '인사담당자', role: 'admin' },
    });
    mocks.getAdminDb.mockReturnValue({});
  });

  it('GET /api/hr/withholding/[yearMonth]: 올바른 YYYY-MM 파라미터 전달 시 데이터 반환', async () => {
    mocks.getWithholdingData.mockResolvedValue({
      live_summary: { year_month: '2026-10', rows: [], total: { people: 0 } },
      snapshot: null,
      diff: null,
      unconfirmed_payrolls: [],
      is_confirmed: false,
    });

    const req = new NextRequest('http://localhost:3000/api/hr/withholding/2026-10');
    const res = await getWithholding(req, { params: Promise.resolve({ yearMonth: '2026-10' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.live_summary.year_month).toBe('2026-10');
  });

  it('GET /api/hr/withholding/[yearMonth]: 잘못된 날짜 형식 전달 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/hr/withholding/invalid-date');
    const res = await getWithholding(req, { params: Promise.resolve({ yearMonth: 'invalid-date' }) });
    expect(res.status).toBe(400);
  });

  it('POST /api/hr/withholding/[yearMonth]/finalize: 미확정 급여 존재 시 409 반환', async () => {
    const err: any = new Error('미확정 급여 존재');
    err.code = 'UNCONFIRMED_PAYROLL_EXISTS';
    mocks.finalizeWithholdingReport.mockRejectedValue(err);

    const req = new NextRequest('http://localhost:3000/api/hr/withholding/2026-10/finalize', { method: 'POST' });
    const res = await postFinalize(req, { params: Promise.resolve({ yearMonth: '2026-10' }) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('UNCONFIRMED_PAYROLL_EXISTS');
  });

  it('GET /api/hr/withholding/[yearMonth]/export?format=csv: CSV 첨부파일 응답 반환', async () => {
    mocks.getWithholdingData.mockResolvedValue({
      live_summary: {
        year_month: '2026-10',
        rows: [{ code: 'A01', name: '근로', category: 'EARNED', people: 1, total_paid: 1000, income_tax: 10, local_tax: 1 }],
        total: { code: 'TOTAL', name: '합계', category: 'TOTAL', people: 1, total_paid: 1000, income_tax: 10, local_tax: 1 },
      },
      snapshot: null,
      diff: null,
      unconfirmed_payrolls: [],
    });

    const req = new NextRequest('http://localhost:3000/api/hr/withholding/2026-10/export?format=csv');
    const res = await getExport(req, { params: Promise.resolve({ yearMonth: '2026-10' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
  });

  it('급여/인사 권한이 없는 일반 사원(role: staff)은 조회 및 확정 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      error: null,
      uid: 'staff-1',
      userData: { company_code: 'COMP_TEST', user_name: '일반사원', role: 'staff', rank: '사원' },
    });
    const getRes = await getWithholding(
      new NextRequest('http://localhost:3000/api/hr/withholding/2026-10'),
      { params: Promise.resolve({ yearMonth: '2026-10' }) }
    );
    expect(getRes.status).toBe(403);

    mocks.verifyUser.mockResolvedValueOnce({
      error: null,
      uid: 'staff-1',
      userData: { company_code: 'COMP_TEST', user_name: '일반사원', role: 'staff', rank: '사원' },
    });
    const postRes = await postFinalize(
      new NextRequest('http://localhost:3000/api/hr/withholding/2026-10/finalize', { method: 'POST' }),
      { params: Promise.resolve({ yearMonth: '2026-10' }) }
    );
    expect(postRes.status).toBe(403);
  });

  it('canViewAllPayroll 권한만 가진 열람자는 확정 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      error: null,
      uid: 'staff-viewer',
      userData: {
        company_code: 'COMP_TEST',
        user_name: '급여열람자',
        role: 'staff',
        custom_permissions: { canViewAllPayroll: true },
      },
    });
    const postRes = await postFinalize(
      new NextRequest('http://localhost:3000/api/hr/withholding/2026-10/finalize', { method: 'POST' }),
      { params: Promise.resolve({ yearMonth: '2026-10' }) }
    );
    expect(postRes.status).toBe(403);
    const json = await postRes.json();
    expect(json.error).toContain('원천징수 자료 확정 권한이 없습니다.');
  });
});
