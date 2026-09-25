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
