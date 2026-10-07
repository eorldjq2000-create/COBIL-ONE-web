import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processQuickExpense } from './quickExpense';

vi.mock('@/services/approval/approvalCreation', () => ({
  createApprovalRequest: vi.fn().mockResolvedValue({ id: 'appr-quick-1', budget_check: { level: 'NONE' } }),
}));
vi.mock('@/services/budget/expenseBudgetGate', () => ({
  notifyBudgetCrossing: vi.fn().mockResolvedValue(undefined),
}));

describe('quickExpense branch_uid 격리 (BR-D2)', () => {
  let mockDb: any;
  let journalSets: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    journalSets = [];
    const policyData = { single_max: 50000, monthly_max: 300000 };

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
              update: vi.fn(),
              delete: vi.fn(),
            })),
            get: vi.fn().mockResolvedValue({ docs: [{ id: 'dept-1' }] }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const perTx = {
          get: vi.fn(async (ref: any) => {
            if (ref.path.includes('QuickExpenseCounters')) return { exists: false, data: () => ({}) };
            if (ref.path.includes('System_Idempotency_Logs')) return { exists: false, data: () => ({}) };
            return { exists: false, data: () => ({}) };
          }),
          set: vi.fn((ref: any, data: any) => {
            if (ref.path.includes('JournalEntries')) {
              journalSets.push({ ref, data });
            }
          }),
          update: vi.fn(),
        };
        return cb(perTx);
      }),
    };
  });

  const baseInput = {
    idempotency_key: '550e8400-e29b-41d4-a716-446655440001',
    amount: 40000,
    memo: '간이지출 메모',
    receipt_url: 'https://assets.cobil.kr/uploads/COMP_A/receipt.jpg',
    account_code: '848' as const,
  };

  it('(a) 작성자 branch_uid B1 → JournalEntries.branch_uid B1', async () => {
    const userData = { dept_ids: ['dept-1'], branch_uid: 'B1' };
    await processQuickExpense(mockDb, 'COMP_A', 'u1', userData, baseInput);
    expect(journalSets).toHaveLength(1);
    expect(journalSets[0].data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → JournalEntries.branch_uid HQ', async () => {
    const userData = { dept_ids: ['dept-1'] };
    await processQuickExpense(mockDb, 'COMP_A', 'u1', userData, baseInput);
    expect(journalSets).toHaveLength(1);
    expect(journalSets[0].data.branch_uid).toBe('HQ');
  });

  it('(c) payload 에 branch_uid 가 오염되어도 actor 기반 branch_uid 유지', async () => {
    const userData = { dept_ids: ['dept-1'], branch_uid: 'B1' };
    const forgedInput = { ...baseInput, branch_uid: 'FORGED_BRANCH' } as any;
    await processQuickExpense(mockDb, 'COMP_A', 'u1', userData, forgedInput);
    expect(journalSets).toHaveLength(1);
    expect(journalSets[0].data.branch_uid).toBe('B1');
  });

  it('(f) 기존 유효성 검증 실패(거절) 시 쓰기 0', async () => {
    const userData = { dept_ids: ['dept-1'], branch_uid: 'B1' };
    const invalidInput = { ...baseInput, receipt_url: 'https://attacker.com/bad.jpg' };
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', userData, invalidInput)).rejects.toThrow();
    expect(journalSets).toHaveLength(0);
  });

  it('다른 필드는 그대로 유지되고 맨 끝에 branch_uid 만 추가됨 확인', async () => {
    const userData = { dept_ids: ['dept-1'], branch_uid: 'B1' };
    await processQuickExpense(mockDb, 'COMP_A', 'u1', userData, baseInput);
    const data = journalSets[0].data;
    expect(data).toMatchObject({
      description: '[간이지출] 간이지출 메모',
      category: '간이지출',
      total_amount: 40000,
      source: 'QUICK_EXPENSE',
      branch_uid: 'B1',
    });
    const keys = Object.keys(data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });
});
