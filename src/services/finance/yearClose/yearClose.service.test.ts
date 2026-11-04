import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({}),
}));

import { queryYearCloseStatus, startYearClose } from './index';
import { ChecklistFailedError, FiscalYearClosedError } from '@/lib/finance/yearClose';

describe('FYC-2: Year Close Query & Start Services', () => {
  let mockDb: any;
  let store: Map<string, any>;

  beforeEach(() => {
    store = new Map();
    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => {
          const docPath = `${colName}/${docId}`;
          return {
            id: docId,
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
                const subDocId = subId || `gen_${Math.random().toString(36).substring(2, 7)}`;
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
              where: vi.fn(() => ({
                select: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    get: vi.fn(async () => {
                      const prefix = `${docPath}/${subCol}/`;
                      const docs: any[] = [];
                      for (const [k, v] of store.entries()) {
                        if (k.startsWith(prefix)) {
                          const id = k.substring(prefix.length);
                          docs.push({ id, data: () => v });
                        }
                      }
                      return { docs };
                    }),
                  })),
                })),
              })),
            })),
          };
        }),
      })),
    };
  });

  it('점검표 조회 시 미마감 월과 미승인 전표를 정상적으로 집계한다', () => {
    store.set('Companies/CO1/JournalEntries/j1', {
      date: '2026-05-10',
      status: 'DRAFT',
      lines: [{ account_code: '101', debit: 1000, credit: 0 }],
    });
    store.set('Companies/CO1/AccountingLocks/2026-01', { locked: true });

    return queryYearCloseStatus(mockDb, 'CO1', 2026).then((res) => {
      expect(res.year).toBe(2026);
      expect(res.status).toBe('OPEN');
      expect(res.checklist.unapproved_entries_count).toBe(1);
      expect(res.checklist.unlocked_months.length).toBe(11);
      expect(res.checklist.can_start).toBe(false);
    });
  });

  it('점검표가 통과되지 않은 상태에서 결산 시작(start) 시 ChecklistFailedError를 던진다', async () => {
    store.set('Companies/CO1/JournalEntries/j1', {
      date: '2026-05-10',
      status: 'DRAFT',
      lines: [{ account_code: '101', debit: 1000, credit: 0 }],
    });

    await expect(startYearClose(mockDb, 'CO1', 2026, 'user1')).rejects.toThrow(
      ChecklistFailedError
    );
  });

  it('이미 마감된 회계연도에 대해 결산 시작 시 FiscalYearClosedError를 던진다', async () => {
    store.set('Companies/CO1/FiscalYears/2026', {
      status: 'CLOSED',
    });

    await expect(startYearClose(mockDb, 'CO1', 2026, 'user1')).rejects.toThrow(
      FiscalYearClosedError
    );
  });

  it('점검 통과 시 상태가 CLOSING으로 업데이트된다', async () => {
    for (let m = 1; m <= 12; m++) {
      const ym = `2026-${String(m).padStart(2, '0')}`;
      store.set(`Companies/CO1/AccountingLocks/${ym}`, { locked: true });
    }

    const res = await startYearClose(mockDb, 'CO1', 2026, 'user1');
    expect(res.success).toBe(true);
    expect(res.status).toBe('CLOSING');

    const saved = store.get('Companies/CO1/FiscalYears/2026');
    expect(saved.status).toBe('CLOSING');
  });
});
