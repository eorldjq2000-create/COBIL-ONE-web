import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({}),
}));

import { reopenYearClose } from './index';
import { assertYearOpen, AccountingYearClosedError } from '@/lib/finance/monthLock';

describe('FYC-2: Year Close Reopen Service & Year Lock Helper', () => {
  let mockDb: any;
  let store: Map<string, any>;

  beforeEach(() => {
    store = new Map();
    mockDb = {
      runTransaction: vi.fn(async (callback: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => ref.get()),
          set: vi.fn((ref: any, data: any, opts?: any) => ref.set(data, opts)),
        };
        return callback(tx);
      }),
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => {
          const effectiveId = docId || `id_${Math.random().toString(36).substring(2, 7)}`;
          const docPath = `${colName}/${effectiveId}`;
          return {
            id: effectiveId,
            path: docPath,
            get: vi.fn(async () => {
              const val = store.get(docPath);
              return { exists: !!val, data: () => val };
            }),
            set: vi.fn(async (data: any, opts?: any) => {
              if (opts?.merge && store.has(docPath)) {
                store.set(docPath, { ...store.get(docPath), ...data });
              } else {
                store.set(docPath, data);
              }
            }),
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((subId?: string) => {
                const subDocId = subId || `sub_${Math.random().toString(36).substring(2, 7)}`;
                const subPath = `${docPath}/${subCol}/${subDocId}`;
                return {
                  id: subDocId,
                  path: subPath,
                  get: vi.fn(async () => {
                    const val = store.get(subPath);
                    return { exists: !!val, data: () => val };
                  }),
                  set: vi.fn(async (data: any, opts?: any) => {
                    if (opts?.merge && store.has(subPath)) {
                      store.set(subPath, { ...store.get(subPath), ...data });
                    } else {
                      store.set(subPath, data);
                    }
                  }),
                };
              }),
            })),
          };
        }),
      })),
    };
  });

  function seedClosedYear() {
    store.set('Companies/CO1/JournalEntries/close_1', {
      type: 'MANUAL',
      date: '2026-12-31',
      status: 'POSTED',
      total_amount: 1000000,
      description: '2026 손익대체전표',
      lines: [
        { account_code: '401', debit: 1000000, credit: 0 },
        { account_code: '375', debit: 0, credit: 1000000 },
      ],
    });
    store.set('Companies/CO1/JournalEntries/cf_1', {
      type: 'MANUAL',
      date: '2027-01-01',
      status: 'POSTED',
      total_amount: 1000000,
      description: '2027 기초이월전표',
      lines: [
        { account_code: '101', debit: 1000000, credit: 0 },
        { account_code: '375', debit: 0, credit: 1000000 },
      ],
    });
    store.set('Companies/CO1/FiscalYears/2026', {
      status: 'CLOSED',
      closing_entry_ids: ['close_1'],
      carryforward_entry_id: 'cf_1',
      closed_at: '2026-12-31T23:59:59.000Z',
    });
    store.set('Companies/CO1/AccountingLocks/2026-12', { locked: true });
  }

  it('비 master 사용자의 재오픈 시도는 거부된다', async () => {
    seedClosedYear();

    await expect(
      reopenYearClose(mockDb, {
        company_code: 'CO1',
        year: 2026,
        uid: 'user_staff',
        reason: '수정 필요',
        userData: { role: 'admin' },
      })
    ).rejects.toThrow('대표(master)만');
  });

  it('재오픈 사유가 없으면 거부된다', async () => {
    seedClosedYear();

    await expect(
      reopenYearClose(mockDb, {
        company_code: 'CO1',
        year: 2026,
        uid: 'user_master',
        reason: '   ',
        userData: { role: 'master' },
      })
    ).rejects.toThrow('재오픈 사유는 필수');
  });

  it('재오픈 시 역분개 전표가 생성되고 12월 잠금만 해제되며 이력이 보존된다', async () => {
    seedClosedYear();

    const res = await reopenYearClose(mockDb, {
      company_code: 'CO1',
      year: 2026,
      uid: 'user_master',
      reason: '12월 기말 재고 조정 분개 누락',
      userData: { role: 'master' },
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('OPEN');
    expect(res.reversal_entry_ids).toHaveLength(2);

    const fiscalDoc = store.get('Companies/CO1/FiscalYears/2026');
    expect(fiscalDoc.status).toBe('OPEN');
    expect(fiscalDoc.reopen_history).toHaveLength(1);
    expect(fiscalDoc.reopen_history[0].reason).toBe('12월 기말 재고 조정 분개 누락');

    // 12월 잠금 해제 확인 (SPEC §3)
    const lock12 = store.get('Companies/CO1/AccountingLocks/2026-12');
    expect(lock12.locked).toBe(false);
  });

  describe('monthLock assertYearOpen Helper', () => {
    it('FiscalYears가 CLOSED 상태이면 AccountingYearClosedError를 던진다', async () => {
      seedClosedYear();
      await expect(assertYearOpen(mockDb, 'CO1', 2026)).rejects.toThrow(
        AccountingYearClosedError
      );
    });

    it('FiscalYears가 OPEN 상태이면 통과한다', async () => {
      store.set('Companies/CO1/FiscalYears/2026', { status: 'OPEN' });
      await expect(assertYearOpen(mockDb, 'CO1', 2026)).resolves.not.toThrow();
    });

    it('FiscalYears 문서가 없으면 통과한다', async () => {
      await expect(assertYearOpen(mockDb, 'CO1', 2025)).resolves.not.toThrow();
    });
  });
});
