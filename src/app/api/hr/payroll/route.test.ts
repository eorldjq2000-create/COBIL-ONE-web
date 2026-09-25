import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  createPayroll: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/hr.service', () => ({ hrService: { createPayroll: mocks.createPayroll } }));

import { POST, PUT } from './route';

describe('Payroll API Guardrails (/api/hr/payroll)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validUserData = {
    company_code: 'COMP-A',
    role: 'admin',
    custom_permissions: { canViewAllPayroll: true },
  };

  const createReq = (body: any, headers: Record<string, string> = { 'Idempotency-Key': 'key-1' }) =>
    new NextRequest('http://localhost:3000/api/hr/payroll', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

  const mockAdminDbSubDoc = (docSnap: any, setMock: any = vi.fn().mockResolvedValue(undefined)) => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(docSnap), set: setMock })),
          })),
        })),
      })),
    });
  };

  it('헤더 없음 (Idempotency-Key 누락) → 400', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq({ employee_uid: 'emp-1' }, {}));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Idempotency-Key');
  });

  it('권한 없음 (canViewAllPayroll/대표 없음) → 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-normal',
      userData: { company_code: 'COMP-A', role: 'member', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq({ employee_uid: 'emp-1' }));
    expect(res.status).toBe(403);
  });

  it('직접입력인데 tax_type 없음 → 400 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockAdminDbSubDoc({ exists: false });

    const res = await POST(createReq({ employee_name: '홍길동', base_salary: 3000000 }));
    expect(res.status).toBe(400);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    const body = await res.json();
    expect(body.error).toContain('employee_uid');
  });

  it('직접입력(employee_uid 없음 + 알바 tax_type + 이름) → 저장·employee_uid null', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockAdminDbSubDoc({ exists: false });
    mocks.createPayroll.mockResolvedValue({ id: 'payroll-direct-1' });

    const res = await POST(createReq({
      employee_name: '김알바',
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
    }));

    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(1);
    const callPayload = mocks.createPayroll.mock.calls[0][1];
    expect(callPayload.employee_uid).toBeNull();
    expect(callPayload.is_external).toBe(true);
    expect(callPayload.tax_type).toBe('FREELANCER_3_3');
    expect(callPayload.employee_name).toBe('김알바');
  });

  it('다른 회사 employee_uid → 400 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: false }),
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })),
          })),
        })),
      })),
    });

    const res = await POST(createReq({ employee_uid: 'emp-other-company', base_salary: 3000000 }));
    expect(res.status).toBe(400);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    const body = await res.json();
    expect(body.error).toContain('해당 회사 소속 직원이 아닙니다');
  });

  it('멱등키 중복 → 두 번째 쓰기 0회 및 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockAdminDbSubDoc({ exists: true, data: () => ({ payrollId: 'pay-existing-123' }) });

    const res = await POST(createReq({ employee_uid: 'emp-1' }, { 'Idempotency-Key': 'key-duplicate' }));
    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    const body = await res.json();
    expect(body.duplicated).toBe(true);
    expect(body.id).toBe('pay-existing-123');
  });

  it('PUT: PAID 상태 명세서 수정 시도 → 409', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockAdminDbSubDoc({ exists: true, data: () => ({ status: 'PAID', base_salary: 3000000 }) });

    const res = await PUT(new NextRequest('http://localhost:3000/api/hr/payroll', {
      method: 'PUT',
      body: JSON.stringify({ payrollId: 'pay-paid-1', base_salary: 3500000 }),
    }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('지급 완료된 급여');
  });

  it('hrService 가 status 400 던지면 해당 메시지로 400 응답 전달', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A' }) }),
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }), set: vi.fn().mockResolvedValue(undefined) })),
          })),
        })),
      })),
    });

    const err: any = new Error('총지급액에서 공제액을 차감한 금액이 실지급액(net_pay)과 일치하지 않습니다.');
    err.status = 400;
    mocks.createPayroll.mockRejectedValue(err);

    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000, net_pay: 9999999 }, { 'Idempotency-Key': 'key-err-400' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('총지급액에서 공제액을 차감한 금액이 실지급액(net_pay)과 일치하지 않습니다.');
  });
});
