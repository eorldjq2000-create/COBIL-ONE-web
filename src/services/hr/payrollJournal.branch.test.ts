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

describe('payrollJournal branch_uid 격리 (BR-D2)', () => {
  let txGet: any, txSet: any, mockDb: any;
  let journalSetCalls: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    journalSetCalls = [];
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.getPostingMode.mockResolvedValue('IMPORTANT_ONLY');
    txGet = vi.fn();
    txSet = vi.fn((ref: any, data: any) => {
      if (ref.path.includes('JournalEntries')) journalSetCalls.push({ ref, data });
    });

    mockDb = {
      runTransaction: vi.fn(async (cb: any) => cb({ get: txGet, set: txSet, update: vi.fn(), delete: vi.fn() })),
      collection: vi.fn((col: string) => ({
        doc: vi.fn((id: string) => {
          if (col === 'Users') {
            return { get: vi.fn().mockResolvedValue({ exists: id === 'u-b1', data: () => ({ branch_uid: id === 'u-b1' ? 'B1' : undefined }) }) };
          }
          return {
            collection: vi.fn((sub: string) => ({
              doc: vi.fn((subId: string) => ({ id: subId, path: `Companies/${id}/${sub}/${subId}` })),
            })),
          };
        }),
      })),
    };
  });

  const setupTxGet = (payroll: any) => {
    txGet.mockImplementation(async (ref: any) => {
      if (ref.path.includes('Payrolls/')) return { exists: Boolean(payroll), data: () => payroll || {} };
      return { exists: false, data: () => ({}) };
    });
  };

  const basePayroll = {
    month: '2026-10', status: 'UNPAID', net_pay: 2500000, employee_name: '홍길동', branch_uid: 'B1',
  };

  it('(d) 원천 급여 문서 branch_uid B1 → 지급 전표 branch_uid B1', async () => {
    setupTxGet(basePayroll);
    const res = await handlePayrollPutSync({
      adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-1', updateFields: { status: 'PAID' }, uid: 'u-admin',
    });
    expect(res.error).toBeUndefined();
    expect(journalSetCalls).toHaveLength(1);
    expect(journalSetCalls[0].data.branch_uid).toBe('B1');
  });

  it('(b) 원천 급여 문서 지점 없음 → 작성자 지점/HQ', async () => {
    setupTxGet({ ...basePayroll, branch_uid: undefined });
    const res = await handlePayrollPutSync({
      adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-1', updateFields: { status: 'PAID' }, uid: 'u-nohq',
    });
    expect(res.error).toBeUndefined();
    expect(journalSetCalls).toHaveLength(1);
    expect(journalSetCalls[0].data.branch_uid).toBe('HQ');
  });

  it('(c) updateFields 에 임의의 branch_uid 전달되어도 원천 지점 유지', async () => {
    setupTxGet(basePayroll);
    const res = await handlePayrollPutSync({
      adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-1',
      updateFields: { status: 'PAID', branch_uid: 'FORGED_BRANCH' }, uid: 'u-admin',
    });
    expect(res.error).toBeUndefined();
    expect(journalSetCalls).toHaveLength(1);
    expect(journalSetCalls[0].data.branch_uid).toBe('B1');
  });

  it('(f) 유효성 오류 시 쓰기 0', async () => {
    setupTxGet(basePayroll);
    const res = await handlePayrollPutSync({
      adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-1', updateFields: { base_salary: -100 }, uid: 'u-admin',
    });
    expect(res.error).toBeDefined();
    expect(journalSetCalls).toHaveLength(0);
  });

  it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
    setupTxGet(basePayroll);
    await handlePayrollPutSync({
      adminDb: mockDb, company_code: 'COMP-A', payrollId: 'pay-1', updateFields: { status: 'PAID' }, uid: 'u-admin',
    });
    const data = journalSetCalls[0].data;
    expect(data).toMatchObject({
      type: 'MANUAL', total_amount: 2500000, source: 'PAYROLL_PAYMENT', branch_uid: 'B1',
    });
    const keys = Object.keys(data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });
});
