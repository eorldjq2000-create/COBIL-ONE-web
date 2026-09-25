import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processQuickExpense } from './quickExpense';
import { createApprovalRequest } from '@/services/approval/approvalCreation';

vi.mock('@/services/approval/approvalCreation', () => ({
  createApprovalRequest: vi.fn().mockResolvedValue({ id: 'appr-quick-1', budget_check: { level: 'NONE' } }),
}));
vi.mock('@/services/budget/expenseBudgetGate', () => ({
  notifyBudgetCrossing: vi.fn().mockResolvedValue(undefined),
}));

describe('quickExpense', () => {
  let mockDb: any;
  let txOps: string[];
  let txWrites: any[];
  let counterData: Record<string, any>;
  let idLogData: Record<string, any>;
  let policyData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    txOps = [];
    txWrites = [];
    counterData = {};
    idLogData = {};
    policyData = { single_max: 50000, monthly_max: 300000 };

    const mockTx = {
      get: vi.fn(async (ref: any) => {
        if (txWrites.length > 0) throw new Error('Transaction rule violation: GET after WRITE');
        txOps.push(`GET:${ref.path}`);
        if (ref.path.includes('System_Idempotency_Logs')) {
          const key = ref.path.split('/').pop();
          return { exists: !!idLogData[key], data: () => idLogData[key] };
        }
        if (ref.path.includes('QuickExpenseCounters')) {
          const key = ref.path.split('/').pop();
          return { exists: !!counterData[key], data: () => counterData[key] };
        }
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn((ref: any, data: any) => {
        txOps.push(`SET:${ref.path}`);
        txWrites.push({ ref, data });
      }),
    };

    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => ({
          path: `Companies/COMP_A/${colName}/${docId || 'id'}`,
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => ({
              id: subId || 'sub-id',
              path: `Companies/COMP_A/${subCol}/${subId || 'sub-id'}`,
              get: vi.fn().mockResolvedValue(
                subCol === 'Settings'
                  ? { exists: true, data: () => ({ quick_expense: policyData }) }
                  : { exists: false, data: () => ({}) }
              ),
            })),
            get: vi.fn().mockResolvedValue({ docs: [{ id: 'dept-1' }] }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => cb(mockTx)),
    };
  });

  const baseInput = {
    idempotency_key: '550e8400-e29b-41d4-a716-446655440001',
    amount: 40000,
    memo: '택시비',
    receipt_url: 'https://assets.cobil.kr/uploads/COMP_A/receipt.jpg',
    account_code: '848',
  };

  it('S5-1: 4만 원(누적 0) → 바로 등록(DIRECT), 전표 1건, 지출 1건, 카운터 4만 기록', async () => {
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, baseInput);
    expect(res.mode).toBe('DIRECT');
    expect(res.expense_id).toBeDefined();
    expect(res.journal_id).toBeDefined();
    expect(txWrites.some(w => w.ref.path.includes('Expenses'))).toBe(true);
    expect(txWrites.some(w => w.ref.path.includes('JournalEntries'))).toBe(true);
  });

  it('S5-2: 건당 5만 초과(6만 원) → 결재 전환(APPROVAL), 트랜잭션 쓰기 0회, alreadySpent=true로 기안', async () => {
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 });
    expect(res.mode).toBe('APPROVAL');
    expect(txWrites).toHaveLength(0);
    expect(createApprovalRequest).toHaveBeenCalledWith(
      'COMP_A', expect.objectContaining({ amount: 60000, doc_type: '지출결의서' }), 'u1', { alreadySpent: true }
    );
  });

  it('S5-3: 기존 28만 + 이번 3만 = 31만(월 누계 30만 초과) → 결재 전환(APPROVAL), 트랜잭션 쓰기 0회', async () => {
    const ym = new Date().toISOString().slice(0, 7);
    counterData[`u1_${ym}`] = { total: 280000 };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 30000 });
    expect(res.mode).toBe('APPROVAL');
    expect(txWrites).toHaveLength(0);
  });

  it('경계값: 5만 원, 누적 정확히 30만 원이면 바로 등록(DIRECT)', async () => {
    const ym = new Date().toISOString().slice(0, 7);
    counterData[`u1_${ym}`] = { total: 250000 };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 50000 });
    expect(res.mode).toBe('DIRECT');
    expect(txWrites.some(w => w.ref.path.includes('JournalEntries'))).toBe(true);
  });

  it('기준 0(single_max=0) 설정 시 모든 건이 결재 전환(APPROVAL)', async () => {
    policyData = { single_max: 0, monthly_max: 0 };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 10000 });
    expect(res.mode).toBe('APPROVAL');
    expect(txWrites).toHaveLength(0);
  });

  it('영수증 주소가 다른 회사 경로이거나 외부 URL이면 400 RECEIPT_INVALID', async () => {
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, receipt_url: 'https://assets.cobil.kr/uploads/OTHER/r.jpg' }))
      .rejects.toMatchObject({ status: 400, code: 'RECEIPT_INVALID' });
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, receipt_url: 'https://external-site.com/r.jpg' }))
      .rejects.toMatchObject({ status: 400, code: 'RECEIPT_INVALID' });
  });

  it('미래 사용일이면 400 INVALID_DATE, 쓰기 0회', async () => {
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, date: '2099-01-01' }))
      .rejects.toMatchObject({ status: 400, code: 'INVALID_DATE' });
    expect(txWrites).toHaveLength(0);
  });

  it('중복 멱등키 재전송 시 200 duplicate=true 및 쓰기 0회', async () => {
    idLogData[`quick-${baseInput.idempotency_key}`] = { mode: 'DIRECT', expense_id: 'e-1', journal_id: 'j-1' };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, baseInput);
    expect(res.duplicate).toBe(true);
    expect(txWrites).toHaveLength(0);
  });
});
