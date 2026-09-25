import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FinanceService } from '../finance.service';
import { JournalEntrySchema } from '@/validators/journalEntry.schema';

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(),
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

describe('budgetWritePaths', () => {
  let mockDb: any;
  let mockTransaction: any;
  let setCalls: any[];
  let updateCalls: any[];
  let deleteCalls: any[];

  beforeEach(() => {
    setCalls = [];
    updateCalls = [];
    deleteCalls = [];
    mockTransaction = {
      set: vi.fn((ref: any, data: any) => { setCalls.push({ ref, data }); }),
      update: vi.fn((ref: any, data: any) => { updateCalls.push({ ref, data }); }),
      delete: vi.fn((ref: any) => { deleteCalls.push({ ref }); }),
      get: vi.fn(),
    };
    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || 'mock-id',
          path: `Companies/COMP_A/${colName}/${docId || 'mock-id'}`,
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => ({
              id: subId || `mock-${subCol}-id`,
              path: `Companies/COMP_A/${subCol}/${subId || `mock-${subCol}-id`}`,
            })),
          })),
        })),
      })),
      runTransaction: vi.fn((cb: any) => cb(mockTransaction)),
    };
  });

  it('createApprovedExpenseAndJournalInTransaction: 전표에 department_id 전달 및 지출에 journal_id 저장', async () => {
    const res = await FinanceService.createApprovedExpenseAndJournalInTransaction(
      mockDb, mockTransaction, 'COMP_A', {
        title: '접대 식대', amount: 50000, date: '2026-05-10', account_code: '813',
        department_id: 'dept-sales', created_by: 'user-1',
      }
    );

    expect(res.expenseId).toBeDefined();
    expect(res.journalId).toBeDefined();
    expect(res.posting).toEqual({
      department_id: 'dept-sales', account_code: '813', date: '2026-05-10', amount: 50000,
    });

    const expenseSet = setCalls.find(c => c.ref.path.includes('Expenses'));
    const journalSet = setCalls.find(c => c.ref.path.includes('JournalEntries'));
    expect(expenseSet.data.journal_id).toBe(journalSet.ref.id);
    expect(expenseSet.data.department_id).toBe('dept-sales');
    expect(journalSet.data.department_id).toBe('dept-sales');
    expect(journalSet.data.lines[0].account_code).toBe('813');
  });

  it('createExpense: 정상 등록 시 지출 1, 전표 1, 멱등 로그 1 생성', async () => {
    const { getFirestore } = await import('firebase-admin/firestore');
    vi.mocked(getFirestore).mockReturnValue(mockDb);

    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref.path.includes('System_Idempotency_Logs')) return { exists: false, data: () => ({}) };
      if (ref.path.includes('Departments')) return { exists: true, data: () => ({ name: '영업부' }) };
      return { exists: false, data: () => ({}) };
    });

    const res = await FinanceService.createExpense('COMP_A', {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
      title: '비품 구매', category: 'VARIABLE', amount: 30000, date: '2026-05-12',
      branch: '본사', account_code: '830', department_id: 'dept-ops',
    }, 'user-admin');

    expect(res.expenseId).toBeDefined();
    expect(res.journalId).toBeDefined();
    expect(setCalls.filter(c => c.ref.path.includes('Expenses'))).toHaveLength(1);
    expect(setCalls.filter(c => c.ref.path.includes('JournalEntries'))).toHaveLength(1);
    expect(setCalls.filter(c => c.ref.path.includes('System_Idempotency_Logs'))).toHaveLength(1);

    const journalSet = setCalls.find(c => c.ref.path.includes('JournalEntries'));
    expect(journalSet.data.source).toBe('EXPENSE_CALENDAR');
    expect(journalSet.data.department_id).toBe('dept-ops');
  });

  it('createExpense: 멱등성 키 충돌 시 쓰기 0회 에러 발생', async () => {
    const { getFirestore } = await import('firebase-admin/firestore');
    vi.mocked(getFirestore).mockReturnValue(mockDb);
    mockTransaction.get.mockResolvedValueOnce({ exists: true, data: () => ({}) });

    await expect(FinanceService.createExpense('COMP_A', {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
      title: '비품 구매', category: 'VARIABLE', amount: 30000, date: '2026-05-12',
      branch: '본사', account_code: '830', department_id: 'dept-ops',
    }, 'user-admin')).rejects.toThrow('Idempotency collision');

    expect(setCalls).toHaveLength(0);
  });

  it('deleteExpense: 연결 전표가 있으면 VOID 처리, 없으면 전표 쓰기 0회', async () => {
    const { getFirestore } = await import('firebase-admin/firestore');
    vi.mocked(getFirestore).mockReturnValue(mockDb);

    // 1) journal_id 있는 경우
    mockTransaction.get
      .mockResolvedValueOnce({ exists: true, data: () => ({ created_by: 'u1', journal_id: 'j-1' }) })
      .mockResolvedValueOnce({ exists: true, data: () => ({ status: 'POSTED' }) });

    await FinanceService.deleteExpense('COMP_A', 'exp-1', 'u1', true);
    expect(deleteCalls).toHaveLength(1);
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].data.status).toBe('VOID');

    // 2) journal_id 없는 옛 지출
    deleteCalls = [];
    updateCalls = [];
    mockTransaction.get.mockResolvedValueOnce({ exists: true, data: () => ({ created_by: 'u1' }) });
    await FinanceService.deleteExpense('COMP_A', 'exp-old', 'u1', true);
    expect(deleteCalls).toHaveLength(1);
    expect(updateCalls).toHaveLength(0);
  });

  it('JournalEntrySchema.parse: department_id 및 post_review 필드를 버리지 않고 유지', () => {
    const raw = {
      type: 'MANUAL',
      date: '2026-05-10',
      total_amount: 50000,
      description: '부서 전표',
      status: 'POSTED',
      lines: [
        { account_code: '813', debit: 50000, credit: 0 },
        { account_code: '253', debit: 0, credit: 50000 },
      ],
      department_id: 'dept-sales-01',
      post_review: 'PENDING',
    };
    const parsed = JournalEntrySchema.parse(raw);
    expect(parsed.department_id).toBe('dept-sales-01');
    expect(parsed.post_review).toBe('PENDING');
  });
});
