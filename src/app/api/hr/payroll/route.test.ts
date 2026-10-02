import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(), createPayroll: vi.fn(), checkModuleEntitlement: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/hr.service', () => ({ hrService: { createPayroll: mocks.createPayroll } }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
import { POST, PUT } from './route';

describe('Payroll API Guardrails (/api/hr/payroll)', () => {
  const validUserData = { company_code: 'COMP-A', role: 'admin', custom_permissions: { canViewAllPayroll: true } };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true); mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
  });
  const createReq = (body: any, headers: Record<string, string> = { 'Idempotency-Key': 'key-payroll-001' }) =>
    new NextRequest('http://localhost:3000/api/hr/payroll', { method: 'POST', headers, body: JSON.stringify(body) });

  const mockAdminDbSubDoc = (docSnap: any = { exists: false }, setMock = vi.fn().mockResolvedValue(undefined),
    deleteMock = vi.fn().mockResolvedValue(undefined), payrollSnap: any = { exists: false }, createMock?: any) => {
    const defaultCreate = vi.fn(async () => {
      if (docSnap?.exists) { const err: any = new Error('ALREADY_EXISTS'); err.code = 6; throw err; }
      return { writeTime: new Date() };
    });
    const subDoc = (subCol: string) => {
      if (subCol === 'Payrolls') return {
        get: vi.fn().mockImplementation(async () => (payrollSnap instanceof Function ? payrollSnap() : payrollSnap)),
        update: vi.fn().mockResolvedValue(undefined),
      };
      if (subCol === 'PayrollLocks') return { get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ locked: false }) }) };
      if (subCol === 'JournalEntries') return { get: vi.fn().mockResolvedValue({ exists: false }), delete: vi.fn(), update: vi.fn() };
      if (subCol === 'Users') return { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A' }) }) };
      return { get: vi.fn().mockResolvedValue(docSnap), set: setMock, create: createMock || defaultCreate, delete: deleteMock };
    };
    const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
      get: vi.fn(async (r: any) => (r?.get ? r.get() : { exists: false })),
      set: vi.fn(async (r: any, d: any, o?: any) => (r?.set ? r.set(d, o) : undefined)),
      update: vi.fn(async (r: any, d: any) => (r?.update ? r.update(d) : undefined)),
      delete: vi.fn(async (r: any) => (r?.delete ? r.delete() : undefined)),
    }));
    mocks.getAdminDb.mockReturnValue({
      runTransaction,
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A' }) }),
          collection: vi.fn((subCol: string) => ({ doc: vi.fn(() => subDoc(subCol)) })),
        })),
      })),
    });
    return { setMock, deleteMock };
  };

  it('Idempotency-Key 누락 또는 규격 불일치(영숫자·하이픈 8~64자) → 400 및 쓰기 0', async () => {
    mockAdminDbSubDoc({ exists: false });
    for (const key of [undefined, 'short', 'a'.repeat(65), 'key_with_under!']) {
      const headers: Record<string, string> = key ? { 'Idempotency-Key': key } : {};
      const res = await POST(createReq({ employee_uid: 'emp-1' }, headers));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('Idempotency-Key');
    }
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
  });
  it('권한 없음 (canViewAllPayroll/대표 없음) → 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-normal', userData: { company_code: 'COMP-A', role: 'member', rank: '사원' } });
    expect((await POST(createReq({ employee_uid: 'emp-1' }))).status).toBe(403);
  });
  it('직접입력인데 tax_type 없음 → 400 및 쓰기 0', async () => {
    mockAdminDbSubDoc({ exists: false });
    const res = await POST(createReq({ employee_name: '홍길동', base_salary: 3000000 }));
    expect(res.status).toBe(400);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).error).toContain('employee_uid');
  });
  it('직접입력(employee_uid 없음 + 알바 tax_type + 이름) → 저장·employee_uid null', async () => {
    mockAdminDbSubDoc({ exists: false });
    mocks.createPayroll.mockResolvedValue({ id: 'payroll-direct-1' });
    const res = await POST(createReq({ employee_name: '김알바', tax_type: 'FREELANCER_3_3', base_salary: 1000000 }));
    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(1);
    const p = mocks.createPayroll.mock.calls[0][1];
    expect(p.employee_uid).toBeNull();
    expect(p.is_external).toBe(true);
    expect(p.tax_type).toBe('FREELANCER_3_3');
  });
  it('다른 회사 employee_uid → 400 및 쓰기 0', async () => {
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }), collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) })) })) })) });
    const res = await POST(createReq({ employee_uid: 'emp-other-company', base_salary: 3000000 }));
    expect(res.status).toBe(400);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).error).toContain('해당 회사 소속 직원이 아닙니다');
  });
  it('멱등키 중복 → 두 번째 쓰기 0회 및 200 반환', async () => {
    mockAdminDbSubDoc({ exists: true, data: () => ({ payrollId: 'pay-existing-123' }) });
    const res = await POST(createReq({ employee_uid: 'emp-1' }, { 'Idempotency-Key': 'key-duplicate' }));
    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).id).toBe('pay-existing-123');
  });
  it('PUT: PAID 상태 명세서 수정 시도 → 409', async () => {
    const paidSnap = { exists: true, data: () => ({ status: 'PAID', base_salary: 3000000 }) };
    mockAdminDbSubDoc(paidSnap, vi.fn(), vi.fn(), paidSnap);
    const res = await PUT(new NextRequest('http://localhost:3000/api/hr/payroll', { method: 'PUT', body: JSON.stringify({ payrollId: 'pay-paid-1', base_salary: 3500000 }) }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('지급 완료된 급여');
  });
  it('hrService 가 status 400 던지면 해당 메시지로 400 응답 전달', async () => {
    const { deleteMock } = mockAdminDbSubDoc({ exists: false });
    const err: any = new Error('총지급액에서 공제액을 차감한 금액이 실지급액(net_pay)과 일치하지 않습니다.');
    err.status = 400; mocks.createPayroll.mockRejectedValue(err);
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000, net_pay: 9999999 }, { 'Idempotency-Key': 'key-err-400' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('총지급액에서 공제액을 차감한 금액이 실지급액(net_pay)과 일치하지 않습니다.');
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });
  it('같은 키 동시 2건(두 번째는 PENDING 을 봄) → createPayroll 1회·두 번째 409', async () => {
    mockAdminDbSubDoc({ exists: true, data: () => ({ status: 'PENDING', employee_uid: 'emp-1', employee_name: '', month: '', gross_amount: 3000000 }) });
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000 }, { 'Idempotency-Key': 'key-pending-simul' }));
    expect(res.status).toBe(409);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).error).toContain('처리 중');
  });
  it('DONE 재요청 → duplicated', async () => {
    mockAdminDbSubDoc({ exists: true, data: () => ({ status: 'DONE', payrollId: 'pay-done-999', employee_uid: 'emp-1', employee_name: '홍길동', month: '2026-09', gross_amount: 3000000 }) });
    const res = await POST(createReq({ employee_uid: 'emp-1', employee_name: '홍길동', month: '2026-09', base_salary: 3000000 }, { 'Idempotency-Key': 'key-done-req' }));
    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).id).toBe('pay-done-999');
  });
  it('같은 키 다른 지문 → 409·쓰기 0', async () => {
    mockAdminDbSubDoc({ exists: true, data: () => ({ status: 'DONE', payrollId: 'pay-done-111', employee_uid: 'emp-1', employee_name: '홍길동', month: '2026-09', gross_amount: 3000000 }) });
    const res = await POST(createReq({ employee_uid: 'emp-2', employee_name: '김철수', month: '2026-09', base_salary: 3000000 }, { 'Idempotency-Key': 'key-done-111' }));
    expect(res.status).toBe(409);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).error).toContain('키 재사용');
  });
  it('createPayroll 실패 → 멱등 문서 삭제', async () => {
    const { deleteMock } = mockAdminDbSubDoc({ exists: false });
    mocks.createPayroll.mockRejectedValue(new Error('HR Service Error'));
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000 }, { 'Idempotency-Key': 'key-fail-del' }));
    expect(res.status).toBe(500);
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });
  it('Payrolls/{key} 이미 있음(멱등 문서는 PENDING) → duplicated 200·createPayroll 0', async () => {
    mockAdminDbSubDoc({ exists: true, data: () => ({ status: 'PENDING' }) }, vi.fn(), vi.fn(), { exists: true, id: 'key-pay-123', data: () => ({ base_salary: 3000000 }) });
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000 }, { 'Idempotency-Key': 'key-pay-123' }));
    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).id).toBe('key-pay-123');
  });
  it('create 선점 실패 후 get 없음 → 409·쓰기 0', async () => {
    const failCreate = vi.fn(async () => { const err: any = new Error('ALREADY_EXISTS'); err.code = 6; throw err; });
    mockAdminDbSubDoc({ exists: false }, vi.fn(), vi.fn(), { exists: false }, failCreate);
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000 }, { 'Idempotency-Key': 'key-race-deleted' }));
    expect(res.status).toBe(409);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
    expect((await res.json()).error).toContain('처리 중');
  });
  it('같은 키 재요청 → 급여 문서 1개', async () => {
    let payrollCreated = false;
    mocks.createPayroll.mockImplementation(async (_comp: string, _p: any, opts: any) => { payrollCreated = true; return { id: opts?.docId || 'key-retry-1' }; });
    mockAdminDbSubDoc({ exists: false }, vi.fn(), vi.fn(), () => ({ exists: payrollCreated, data: () => ({ base_salary: 3000000 }) }));
    const res1 = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000 }, { 'Idempotency-Key': 'key-retry-1' }));
    expect(res1.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(1);
    const res2 = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000 }, { 'Idempotency-Key': 'key-retry-1' }));
    expect(res2.status).toBe(200);
    expect((await res2.json()).duplicated).toBe(true);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(1);
  });
  it('withholding_rate 90 → 400 및 쓰기 0', async () => {
    mockAdminDbSubDoc({ exists: false });
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000, withholding_rate: 90 }, { 'Idempotency-Key': 'key-rate-90' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('원천징수 비율');
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
  });
  it('children_8_20 -1 → 400 및 쓰기 0', async () => {
    mockAdminDbSubDoc({ exists: false });
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000, children_8_20: -1 }, { 'Idempotency-Key': 'key-child-neg' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('8~20세 자녀 수');
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
  });
  it('children_8_20 및 withholding_rate 정상 저장', async () => {
    mockAdminDbSubDoc({ exists: false });
    mocks.createPayroll.mockResolvedValue({ id: 'key-valid-tax-save' });
    const res = await POST(createReq({ employee_uid: 'emp-1', base_salary: 3000000, children_8_20: 2, withholding_rate: 120 }, { 'Idempotency-Key': 'key-valid-tax-save' }));
    expect(res.status).toBe(200);
    expect(mocks.createPayroll).toHaveBeenCalledTimes(1);
    expect(mocks.createPayroll).toHaveBeenCalledWith('COMP-A',
      expect.objectContaining({ children_8_20: 2, withholding_rate: 120 }),
      expect.objectContaining({ docId: 'key-valid-tax-save' }));
  });
});
