import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWeekly52Hours: vi.fn(),
  calculateSeverancePay: vi.fn(),
  calculateAnnualLeaveAllowance: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/hr/laborComplianceEngine', () => ({
  checkWeekly52Hours: mocks.checkWeekly52Hours,
  calculateSeverancePay: mocks.calculateSeverancePay,
  calculateAnnualLeaveAllowance: mocks.calculateAnnualLeaveAllowance,
}));

import { POST } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: {
    company_code: 'COMP_A',
    role: 'hr_manager',
  },
};

describe('POST /api/hr/labor-compliance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.checkWeekly52Hours.mockReturnValue({ totalHours: 48, isCompliant: true });
    mocks.calculateSeverancePay.mockReturnValue({ severancePay: 3500000 });
    mocks.calculateAnnualLeaveAllowance.mockReturnValue({ allowanceAmount: 850000 });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr/labor-compliance', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = createReq({ type: 'WEEKLY_52_HOURS', payload: { regularHours: 40, overtimeHours: 8, nightHours: 0, holidayHours: 0 } });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.checkWeekly52Hours).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser가 200이어도 company_code 존재 여부를 검사하지 않고 계산을 수행함 (src/app/api/hr/labor-compliance/route.ts:12-16)', async () => {
    // 기대: 코빌원 멀티 테넌트 원칙상 세션에 company_code가 누락되면 401 Unauthorized를 반환해야 함.
    // 실제: route.ts 12-16행에서 error 여부만 검사하고 company_code 검증 없이 계산을 수행함.
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_01',
      userData: {},
    });

    const req = createReq({ type: 'WEEKLY_52_HOURS', payload: { regularHours: 40, overtimeHours: 8, nightHours: 0, holidayHours: 0 } });
    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it('type 또는 payload가 누락되면 400을 반환한다', async () => {
    const res1 = await POST(createReq({ type: 'WEEKLY_52_HOURS' }));
    expect(res1.status).toBe(400);

    const res2 = await POST(createReq({ payload: {} }));
    expect(res2.status).toBe(400);

    expect(mocks.checkWeekly52Hours).not.toHaveBeenCalled();
  });

  it('알 수 없는 type이면 400을 반환한다', async () => {
    const res = await POST(createReq({ type: 'UNKNOWN_TYPE', payload: { foo: 'bar' } }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('알 수 없는 type입니다');
  });

  it('WEEKLY_52_HOURS: 필수 시간 필드 누락 시 400을 반환한다', async () => {
    const res = await POST(createReq({
      type: 'WEEKLY_52_HOURS',
      payload: { regularHours: 40 }, // overtimeHours, nightHours, holidayHours 누락
    }));

    expect(res.status).toBe(400);
    expect(mocks.checkWeekly52Hours).not.toHaveBeenCalled();
  });

  it('SEVERANCE: 필수 퇴직금 계산 필드 누락 시 400을 반환한다', async () => {
    const res = await POST(createReq({
      type: 'SEVERANCE',
      payload: { joinDate: '2024-01-01' }, // retireDate, recent3MonthsTotalWages 누락
    }));

    expect(res.status).toBe(400);
    expect(mocks.calculateSeverancePay).not.toHaveBeenCalled();
  });

  it('ANNUAL_LEAVE: 필수 연차수당 필드 누락 시 400을 반환한다', async () => {
    const res = await POST(createReq({
      type: 'ANNUAL_LEAVE',
      payload: { unusedDays: 5 }, // monthlyOrdinarySalary 누락
    }));

    expect(res.status).toBe(400);
    expect(mocks.calculateAnnualLeaveAllowance).not.toHaveBeenCalled();
  });

  it('정상 경로 1: WEEKLY_52_HOURS 검증 성공 시 결과를 반환한다', async () => {
    const res = await POST(createReq({
      type: 'WEEKLY_52_HOURS',
      payload: { regularHours: 40, overtimeHours: 8, nightHours: 2, holidayHours: 0 },
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.totalHours).toBe(48);
    expect(mocks.checkWeekly52Hours).toHaveBeenCalledWith({
      regularHours: 40,
      overtimeHours: 8,
      nightHours: 2,
      holidayHours: 0,
    });
  });

  it('정상 경로 2: SEVERANCE 계산 성공 시 결과를 반환한다', async () => {
    const res = await POST(createReq({
      type: 'SEVERANCE',
      payload: {
        joinDate: '2023-01-01',
        retireDate: '2026-01-01',
        recent3MonthsTotalWages: 9000000,
      },
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.severancePay).toBe(3500000);
    expect(mocks.calculateSeverancePay).toHaveBeenCalled();
  });

  it('정상 경로 3: ANNUAL_LEAVE 수당 계산 성공 시 결과를 반환한다', async () => {
    const res = await POST(createReq({
      type: 'ANNUAL_LEAVE',
      payload: {
        unusedDays: 10,
        monthlyOrdinarySalary: 3000000,
      },
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.allowanceAmount).toBe(850000);
    expect(mocks.calculateAnnualLeaveAllowance).toHaveBeenCalled();
  });
});
