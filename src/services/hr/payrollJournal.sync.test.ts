import { describe, expect, it, vi, beforeEach } from 'vitest';
import { handlePayrollPutSync } from './payrollJournal';

const mocks = vi.hoisted(() => ({
  checkModuleEntitlement: vi.fn(),
  getPostingMode: vi.fn(),
}));

vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/finance/postingMode', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, getPostingMode: mocks.getPostingMode };
});
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

describe('handlePayrollPutSync Transaction Isolation Tests', () => {
  let txGet: any, txSet: any, txUpdate: any, txDelete: any, mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.getPostingMode.mockResolvedValue('IMPORTANT_ONLY');
    txGet = vi.fn(); txSet = vi.fn(); txUpdate = vi.fn(); txDelete = vi.fn();
    mockDb = {
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({ get: txGet, set: txSet, update: txUpdate, delete: txDelete })),
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || 'mock-id', path: `${col}/${docId || 'mock-id'}`,
          collection: vi.fn((sub: string) => ({
            doc: vi.fn((subId?: string) => ({ id: subId || `mock-${sub}-id`, path: `Companies/${docId}/${sub}/${subId || `mock-${sub}-id`}` })),
          })),
        })),
      })),
    };
  });

  const setupTxGet = ({ payroll, journal, lock }: { payroll?: any; journal?: any; lock?: any }) => {
    const paySnap = { exists: Boolean(payroll), data: () => payroll || {} };
    const jSnap = { exists: Boolean(journal), data: () => journal || {} };
    const lockSnap = { exists: Boolean(lock?.locked), data: () => lock || { locked: false } };
    txGet.mockImplementation(async (ref: any) => {
      if (ref.path.includes('Payrolls/')) return paySnap;
      if (ref.path.includes('PayrollLocks/')) return lockSnap;
      if (ref.path.includes('JournalEntries/')) return jSnap;
      return { exists: false, data: () => ({}) };
    });
  };

  it('① 금액 수정 + DRAFT 전표 → 같은 트랜잭션에서 급여 update 1회·전표 update 1회', async () => {
    setupTxGet({
      payroll: { month: '2026-09', status: 'PENDING', base_salary: 3000000, deduction: 300000, net_pay: 2700000, journal_entry_id: 'j-1', employee_name: '홍길동' },
      journal: { status: 'DRAFT', total_amount: 3000000 },
    });
    const res = await handlePayrollPutSync({ adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-1', updateFields: { base_salary: 3500000 }, uid: 'u-1' });
    expect(res.error).toBeUndefined();
    expect(txUpdate).toHaveBeenCalledTimes(2);
    expect(txSet).toHaveBeenCalledTimes(0);
    expect(txDelete).toHaveBeenCalledTimes(0);
  });

  it('② POSTED 전표 → 409·transaction.update/set/delete 0회', async () => {
    setupTxGet({
      payroll: { month: '2026-09', status: 'PENDING', base_salary: 3000000, deduction: 300000, net_pay: 2700000, journal_entry_id: 'j-p-1' },
      journal: { status: 'POSTED', total_amount: 3000000 },
    });
    const res = await handlePayrollPutSync({ adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-2', updateFields: { base_salary: 3500000 }, uid: 'u-1' });
    expect(res.status).toBe(409);
    expect(res.code).toBe('PAYROLL_JOURNAL_POSTED');
    expect(txUpdate).toHaveBeenCalledTimes(0);
    expect(txSet).toHaveBeenCalledTimes(0);
    expect(txDelete).toHaveBeenCalledTimes(0);
  });

  it('③ PAID→UNPAID + DRAFT 지급 전표 → transaction.delete 1회', async () => {
    setupTxGet({
      payroll: { month: '2026-09', status: 'PAID', payment_journal_id: 'pj-1', net_pay: 3000000 },
      journal: { status: 'DRAFT' },
    });
    const res = await handlePayrollPutSync({ adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-3', updateFields: { status: 'UNPAID' }, uid: 'u-1' });
    expect(res.error).toBeUndefined();
    expect(txDelete).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(txSet).toHaveBeenCalledTimes(0);
  });

  it('④ 회계 미구독 PAID → 지급 전표 set 0회', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    setupTxGet({ payroll: { month: '2026-09', status: 'PENDING', net_pay: 3000000 } });
    const res = await handlePayrollPutSync({ adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-4', updateFields: { status: 'PAID' }, uid: 'u-1' });
    expect(res.error).toBeUndefined();
    expect(txSet).toHaveBeenCalledTimes(0);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(txDelete).toHaveBeenCalledTimes(0);
  });

  it('⑤ 잠긴 달 → 409·쓰기 0회', async () => {
    setupTxGet({
      payroll: { month: '2026-09', status: 'PENDING', base_salary: 3000000 },
      lock: { locked: true },
    });
    const res = await handlePayrollPutSync({ adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-5', updateFields: { bonus: 100000 }, uid: 'u-1' });
    expect(res.status).toBe(409);
    expect(res.code).toBe('PAYROLL_MONTH_LOCKED');
    expect(txUpdate).toHaveBeenCalledTimes(0);
    expect(txSet).toHaveBeenCalledTimes(0);
    expect(txDelete).toHaveBeenCalledTimes(0);
  });

  it('⑥ PUT 금액 -1 → 400·쓰기 0회', async () => {
    const res = await handlePayrollPutSync({ adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-6', updateFields: { base_salary: -1 }, uid: 'u-1' });
    expect(res.status).toBe(400);
    expect(res.error).toContain('0 이상의 정수여야 합니다');
    expect(mockDb.runTransaction).toHaveBeenCalledTimes(0);
    expect(txUpdate).toHaveBeenCalledTimes(0);
    expect(txSet).toHaveBeenCalledTimes(0);
    expect(txDelete).toHaveBeenCalledTimes(0);
  });
});
