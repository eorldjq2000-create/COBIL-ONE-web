import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FinanceService } from './finance.service';

const mockGetFirestore = vi.fn();
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockGetFirestore(),
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

describe('FinanceService branch_uid 격리 (BR-D2)', () => {
  let mockDb: any;
  let journalSetCalls: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    journalSetCalls = [];
    mockDb = {
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockResolvedValue({ exists: uid === 'u-b1', data: () => ({ branch_uid: uid === 'u-b1' ? 'B1' : undefined }) }),
            })),
          };
        }
        return {
          doc: vi.fn((docId?: string) => ({
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((subId?: string) => ({
                id: subId || `mock-${subCol}-id`, path: `Companies/${docId}/${subCol}/${subId || `mock-${subCol}-id`}`,
                get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
              })),
            })),
          })),
        };
      }),
      runTransaction: vi.fn(async (cb: any) => cb({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        set: vi.fn((ref: any, data: any) => { if (ref.path?.includes('JournalEntries')) journalSetCalls.push({ ref, data }); }),
      })),
    };
    mockGetFirestore.mockReturnValue(mockDb);
  });

  const baseExpensePayload = {
    idempotency_key: 'idem-test-12345', title: '택시비', category: '여비교통비', amount: 15000, date: '2026-10-01', memo: '미팅',
  };

  describe('createExpense', () => {
    it('(a) 작성자 Users branch_uid B1 → JournalEntries.branch_uid B1', async () => {
      await FinanceService.createExpense('COMP_A', baseExpensePayload as any, 'u-b1');
      expect(journalSetCalls[0].data.branch_uid).toBe('B1');
    });

    it('(b) 작성자 지점 없음 (HQ)', async () => {
      await FinanceService.createExpense('COMP_A', baseExpensePayload as any, 'u-nohq');
      expect(journalSetCalls[0].data.branch_uid).toBe('HQ');
    });

    it('(c) actorOrBranch 직접 전달 시 그 지점 반영', async () => {
      await FinanceService.createExpense('COMP_A', baseExpensePayload as any, 'u-b1', { branch_uid: 'BRANCH_2' });
      expect(journalSetCalls[0].data.branch_uid).toBe('BRANCH_2');
    });

    it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
      await FinanceService.createExpense('COMP_A', baseExpensePayload as any, 'u-b1');
      const data = journalSetCalls[0].data;
      expect(data).toMatchObject({ type: 'MANUAL', total_amount: 15000, branch_uid: 'B1' });
      const keys = Object.keys(data);
      expect(keys[keys.length - 1]).toBe('branch_uid');
    });
  });

  describe('createApprovedExpenseAndJournalInTransaction', () => {
    let mockTx: any;
    beforeEach(() => {
      mockTx = {
        set: vi.fn((ref: any, data: any) => { if (ref.path?.includes('JournalEntries')) journalSetCalls.push({ ref, data }); }),
      };
    });

    it('(a) 작성자 Users branch_uid B1 → JournalEntries.branch_uid B1', async () => {
      await FinanceService.createApprovedExpenseAndJournalInTransaction(
        mockDb, mockTx, 'COMP_A', { title: '결재 지출', amount: 50000, date: '2026-10-01', created_by: 'u-b1' }
      );
      expect(journalSetCalls[0].data.branch_uid).toBe('B1');
    });

    it('(b) 작성자 지점 없음 → HQ', async () => {
      await FinanceService.createApprovedExpenseAndJournalInTransaction(
        mockDb, mockTx, 'COMP_A', { title: '결재 지출', amount: 50000, date: '2026-10-01', created_by: 'u-unknown' }
      );
      expect(journalSetCalls[0].data.branch_uid).toBe('HQ');
    });

    it('(d) 원천 있는 파생(payload.branch_uid) → 원천 값', async () => {
      await FinanceService.createApprovedExpenseAndJournalInTransaction(
        mockDb, mockTx, 'COMP_A', { title: '결재 지출', amount: 50000, date: '2026-10-01', created_by: 'u-b1', branch_uid: 'SRC_BRANCH' }
      );
      expect(journalSetCalls[0].data.branch_uid).toBe('SRC_BRANCH');
    });

    it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
      await FinanceService.createApprovedExpenseAndJournalInTransaction(
        mockDb, mockTx, 'COMP_A', { title: '결재 지출', amount: 50000, date: '2026-10-01', created_by: 'u-b1' }
      );
      const data = journalSetCalls[0].data;
      expect(data).toMatchObject({ type: 'MANUAL', total_amount: 50000, status: 'POSTED', branch_uid: 'B1' });
      const keys = Object.keys(data);
      expect(keys[keys.length - 1]).toBe('branch_uid');
    });
  });
});
