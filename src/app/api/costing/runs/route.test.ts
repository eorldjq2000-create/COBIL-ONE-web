import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  class MockMonthNotLockedError extends Error {
    readonly status = 409;
    readonly code = 'ACCOUNTING_MONTH_NOT_LOCKED';
    constructor(month: string) {
      super(`${month} 회계 마감 후 계산할 수 있습니다.`);
      this.name = 'MonthNotLockedError';
    }
  }

  return {
    verifyUser: vi.fn(),
    checkWritePermission: vi.fn(),
    listCostRuns: vi.fn(),
    getCostRun: vi.fn(),
    executeMonthlyCostRun: vi.fn(),
    MonthNotLockedError: MockMonthNotLockedError,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/services/costing/costRunService', () => ({
  listCostRuns: mocks.listCostRuns,
  getCostRun: mocks.getCostRun,
  executeMonthlyCostRun: mocks.executeMonthlyCostRun,
  MonthNotLockedError: mocks.MonthNotLockedError,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

import { GET as listRunsGET } from './route';
import { GET as monthGET, POST as monthPOST } from './[month]/route';

describe('/api/costing/runs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/costing/runs: 실행 목록을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A' },
      uid: 'u1',
    });
    mocks.listCostRuns.mockResolvedValue([{ run_id: '2026-10', month: '2026-10' }]);

    const req = new NextRequest('http://localhost/api/costing/runs');
    const res = await listRunsGET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.runs).toHaveLength(1);
  });

  it('POST /api/costing/runs/2026-10: 회계 미마감 시 409 상태코드를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'admin' },
      uid: 'u1',
    });
    mocks.executeMonthlyCostRun.mockRejectedValue(new mocks.MonthNotLockedError('2026-10'));

    const req = new NextRequest('http://localhost/api/costing/runs/2026-10', { method: 'POST' });
    const res = await monthPOST(req, { params: Promise.resolve({ month: '2026-10' }) });
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toContain('회계 마감 후 계산할 수 있습니다');
  });

  it('POST /api/costing/runs/2026-10: 마감 완료 시 실제원가 계산 결과를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'admin' },
      uid: 'u1',
    });
    mocks.executeMonthlyCostRun.mockResolvedValue({
      run_id: '2026-10',
      month: '2026-10',
      status: 'CONFIRMED',
      total_variance: 85000,
      orders: [],
    });

    const req = new NextRequest('http://localhost/api/costing/runs/2026-10', { method: 'POST' });
    const res = await monthPOST(req, { params: Promise.resolve({ month: '2026-10' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.run.month).toBe('2026-10');
    expect(body.run.total_variance).toBe(85000);
  });

  it('GET /api/costing/runs/2026-10: 특정 월의 실행 결과를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A' },
      uid: 'u1',
    });
    mocks.getCostRun.mockResolvedValue({
      run_id: '2026-10',
      month: '2026-10',
      status: 'CONFIRMED',
    });

    const req = new NextRequest('http://localhost/api/costing/runs/2026-10');
    const res = await monthGET(req, { params: Promise.resolve({ month: '2026-10' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.run.month).toBe('2026-10');
  });
});
