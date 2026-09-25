import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FinanceService } from './finance.service';

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(),
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
  },
}));

describe('FinanceService.createApprovedExpenseAndJournalInTransaction', () => {
  let mockDb: any;
  let mockTransaction: any;
  let expenseSetCalls: any[];
  let journalSetCalls: any[];

  beforeEach(() => {
    expenseSetCalls = [];
    journalSetCalls = [];

    mockTransaction = {
      set: vi.fn((ref: any, data: any) => {
        if (ref.path?.includes('Expenses')) {
          expenseSetCalls.push({ ref, data });
        } else if (ref.path?.includes('JournalEntries')) {
          journalSetCalls.push({ ref, data });
        }
      }),
    };

    mockDb = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => ({
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => ({
              id: subId || `mock-${subCol}-id`,
              path: `Companies/${docId}/${subCol}/${subId || `mock-${subCol}-id`}`,
            })),
          })),
        })),
      })),
    };
  });

  it("account_code '830' (소모품비) → 차변 830 / 대변 253", async () => {
    const res = await FinanceService.createApprovedExpenseAndJournalInTransaction(
      mockDb,
      mockTransaction,
      'COMP_A',
      {
        title: '사무용품 구입',
        amount: 50000,
        date: '2026-09-25',
        account_code: '830',
        created_by: 'user-1',
      }
    );

    expect(res.expenseId).toBeDefined();
    expect(res.journalId).toBeDefined();
    expect(expenseSetCalls.length).toBe(1);
    expect(journalSetCalls.length).toBe(1);

    const journal = journalSetCalls[0].data;
    expect(journal.type).toBe('MANUAL');
    expect(journal.status).toBe('POSTED');
    expect(journal.source).toBe('APPROVAL_EXPENSE');
    expect(journal.total_amount).toBe(50000);
    expect(journal.lines).toHaveLength(2);
    expect(journal.lines[0]).toEqual({
      account_code: '830',
      account_name: '소모품비',
      debit: 50000,
      credit: 0,
      memo: '사무용품 구입',
    });
    expect(journal.lines[1]).toEqual({
      account_code: '253',
      account_name: '미지급금',
      debit: 0,
      credit: 50000,
      memo: '사무용품 구입',
    });
  });

  it("account_code '999' (미존재) 또는 '101' (자산) → 848 (잡비)", async () => {
    // 1) account_code '999'
    await FinanceService.createApprovedExpenseAndJournalInTransaction(
      mockDb,
      mockTransaction,
      'COMP_A',
      {
        title: '알 수 없는 지출',
        amount: 30000,
        date: '2026-09-25',
        account_code: '999',
        created_by: 'user-1',
      }
    );

    expect(journalSetCalls[0].data.lines[0].account_code).toBe('848');
    expect(journalSetCalls[0].data.lines[0].account_name).toBe('잡비');
    expect(journalSetCalls[0].data.lines[1].account_code).toBe('253');

    // 2) account_code '101' (현금 - 자산 계정)
    await FinanceService.createApprovedExpenseAndJournalInTransaction(
      mockDb,
      mockTransaction,
      'COMP_A',
      {
        title: '현금 지출',
        amount: 20000,
        date: '2026-09-25',
        account_code: '101',
        created_by: 'user-1',
      }
    );

    expect(journalSetCalls[1].data.lines[0].account_code).toBe('848');
    expect(journalSetCalls[1].data.lines[0].account_name).toBe('잡비');
    expect(journalSetCalls[1].data.lines[1].account_code).toBe('253');
  });

  it('금액 0 → Expenses는 생성되나 전표 0건 (journalId null)', async () => {
    const res = await FinanceService.createApprovedExpenseAndJournalInTransaction(
      mockDb,
      mockTransaction,
      'COMP_A',
      {
        title: '0원 지출',
        amount: 0,
        date: '2026-09-25',
        account_code: '830',
        created_by: 'user-1',
      }
    );

    expect(res.expenseId).toBeDefined();
    expect(res.journalId).toBeNull();
    expect(expenseSetCalls.length).toBe(1);
    expect(journalSetCalls.length).toBe(0);
  });
});

describe('FinanceService.deleteExpense', () => {
  let mockTx: any;
  let expenseData: any;
  let journalData: any;
  let deletedRefs: string[];
  let updatedRefs: any[];

  beforeEach(async () => {
    deletedRefs = [];
    updatedRefs = [];
    expenseData = { created_by: 'user-1', journal_id: 'j-1', approval_doc_id: null };
    journalData = { status: 'POSTED' };

    mockTx = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('Expenses')) return { exists: !!expenseData, data: () => expenseData };
        if (ref.path?.includes('JournalEntries')) return { exists: !!journalData, data: () => journalData };
        return { exists: false, data: () => ({}) };
      }),
      update: vi.fn((ref: any, data: any) => { updatedRefs.push({ ref: ref.path, data }); }),
      delete: vi.fn((ref: any) => { deletedRefs.push(ref.path); }),
    };

    const mockFirestore = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => ({
          path: `Companies/COMP_A/${col}/${docId || 'id'}`,
          collection: vi.fn((subCol: string) => ({ doc: vi.fn((subId?: string) => ({ id: subId || 'id', path: `Companies/COMP_A/${subCol}/${subId || 'id'}` })) })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => cb(mockTx)),
    };
    const { getFirestore } = await import('firebase-admin/firestore');
    (getFirestore as any).mockReturnValue(mockFirestore);
  });

  it('approval_doc_id 있는 지출 삭제 시 409 EXPENSE_HAS_APPROVAL 및 delete/update 0회', async () => {
    expenseData.approval_doc_id = 'appr-doc-123';
    await expect(FinanceService.deleteExpense('COMP_A', 'exp-1', 'user-1', true))
      .rejects.toMatchObject({ statusCode: 409, code: 'EXPENSE_HAS_APPROVAL' });
    expect(deletedRefs).toHaveLength(0);
    expect(updatedRefs).toHaveLength(0);
  });

  it('approval_doc_id 가 null 인 지출 삭제 시 정상 삭제 및 연결 전표 VOID', async () => {
    expenseData.approval_doc_id = null;
    const res = await FinanceService.deleteExpense('COMP_A', 'exp-1', 'user-1', true);
    expect(res.success).toBe(true);
    expect(deletedRefs).toContain('Companies/COMP_A/Expenses/exp-1');
    expect(updatedRefs.some(u => u.ref.includes('JournalEntries') && u.data.status === 'VOID')).toBe(true);
  });
});
