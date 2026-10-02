import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  createPayroll: vi.fn(),
  checkModuleEntitlement: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/hr.service', () => ({ hrService: { createPayroll: mocks.createPayroll } }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));

import { POST, PUT } from './route';

describe('Payroll API F2 Extensions (/api/hr/payroll)', () => {
  const validUserData = { company_code: 'COMP-A', role: 'admin', custom_permissions: { canViewAllPayroll: true } };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: validUserData });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
  });

  const createReq = (body: any, headers: Record<string, string> = { 'Idempotency-Key': 'key-payroll-001' }) =>
    new NextRequest('http://localhost:3000/api/hr/payroll', { method: 'POST', headers, body: JSON.stringify(body) });
  const createPutReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr/payroll', { method: 'PUT', body: JSON.stringify(body) });

  const mockAdminDbSubDoc = (
    docSnap: any = { exists: false },
    payrollSnap: any = { exists: false },
    extra?: { lockSnap?: any; journalSnap?: any; updateMock?: any }
  ) => {
    const subDoc = (subCol: string) => {
      if (subCol === 'Payrolls') return {
        get: vi.fn().mockImplementation(async () => (payrollSnap instanceof Function ? payrollSnap() : payrollSnap)),
        update: extra?.updateMock || vi.fn().mockResolvedValue(undefined),
      };
      if (subCol === 'PayrollLocks') {
        return { get: vi.fn().mockResolvedValue(extra?.lockSnap || { exists: false, data: () => ({ locked: false }) }) };
      }
      if (subCol === 'JournalEntries') {
        return {
          get: vi.fn().mockResolvedValue(extra?.journalSnap || { exists: false }),
          delete: vi.fn().mockResolvedValue(undefined),
          update: vi.fn().mockResolvedValue(undefined),
          doc: vi.fn(() => ({ id: 'new-journal-id' })),
        };
      }
      return {
        get: vi.fn().mockResolvedValue(subCol === 'Users' ? { exists: true, data: () => ({ company_code: 'COMP-A' }) } : docSnap),
        set: vi.fn().mockResolvedValue(undefined),
        create: vi.fn().mockResolvedValue({ writeTime: new Date() }),
        delete: vi.fn().mockResolvedValue(undefined),
        update: vi.fn().mockResolvedValue(undefined),
      };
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
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn(() => subDoc(subCol)),
          })),
        })),
      })),
    });
    return { runTransaction };
  };

  it('POST: 잠긴 달 급여 생성 시도 → 409 PAYROLL_MONTH_LOCKED', async () => {
    mockAdminDbSubDoc(
      { exists: false },
      { exists: false },
      { lockSnap: { exists: true, data: () => ({ locked: true }) } }
    );
    const res = await POST(createReq(
      { employee_uid: 'emp-1', month: '2026-09', base_salary: 3000000 },
      { 'Idempotency-Key': 'key-locked-month' }
    ));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PAYROLL_MONTH_LOCKED');
    expect(mocks.createPayroll).toHaveBeenCalledTimes(0);
  });

  it('PUT: 잠긴 달 급여 수정 시도 → 409 PAYROLL_MONTH_LOCKED', async () => {
    mockAdminDbSubDoc(
      { exists: false },
      { exists: true, data: () => ({ month: '2026-09', status: 'PENDING' }) },
      { lockSnap: { exists: true, data: () => ({ locked: true }) } }
    );
    const res = await PUT(createPutReq({ payrollId: 'pay-locked-1', bonus: 100000 }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PAYROLL_MONTH_LOCKED');
  });

  it('PUT: PAID 상태에서 status: UNPAID 단독 변경 허용', async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    mockAdminDbSubDoc(
      { exists: false },
      { exists: true, data: () => ({ month: '2026-09', status: 'PAID' }) },
      { updateMock }
    );
    const res = await PUT(createPutReq({ payrollId: 'pay-paid-to-unpaid', status: 'UNPAID' }));
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'UNPAID', paid_at: null, paid_by: null })
    );
  });

  it('PUT: PAID 상태에서 status: UNPAID 변경 시 지급 전표가 POSTED이면 409', async () => {
    mockAdminDbSubDoc(
      { exists: false },
      { exists: true, data: () => ({ month: '2026-09', status: 'PAID', payment_journal_id: 'j-pj-posted' }) },
      { journalSnap: { exists: true, data: () => ({ status: 'POSTED' }) } }
    );
    const res = await PUT(createPutReq({ payrollId: 'pay-posted-cancel', status: 'UNPAID' }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PAYMENT_JOURNAL_POSTED');
  });

  it('PUT: 금액 수정 시 연결 급여 전표가 POSTED이면 409', async () => {
    mockAdminDbSubDoc(
      { exists: false },
      { exists: true, data: () => ({ month: '2026-09', status: 'PENDING', base_salary: 3000000, journal_entry_id: 'j-p-1' }) },
      { journalSnap: { exists: true, data: () => ({ status: 'POSTED' }) } }
    );
    const res = await PUT(createPutReq({ payrollId: 'pay-draft-to-edit', base_salary: 3500000 }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('PAYROLL_JOURNAL_POSTED');
  });
});
