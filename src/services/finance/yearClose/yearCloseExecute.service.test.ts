import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({}),
}));

import { executeYearClose } from './index';
import { FiscalYearClosedError, ChecklistFailedError } from '@/lib/finance/yearClose';

describe('FYC-2: Year Close Execute Service (Single Transaction & Idempotency)', () => {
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

  function seedHealthyYear() {
    for (let m = 1; m <= 12; m++) {
      const ym = `2026-${String(m).padStart(2, '0')}`;
      store.set(`Companies/CO1/AccountingLocks/${ym}`, { locked: true });
    }
    store.set('Companies/CO1/JournalEntries/j1', {
      date: '2026-03-01',
      status: 'POSTED',
      lines: [
        { account_code: '101', debit: 1000000, credit: 0 },
        { account_code: '401', debit: 0, credit: 1000000 },
      ],
    });
  }

  it('한 트랜잭션 내에서 손익대체전표, 이월전표, 12개월 잠금, FiscalYears CLOSED 저장을 완료한다', async () => {
    seedHealthyYear();

    const res = await executeYearClose(mockDb, {
      company_code: 'CO1',
      year: 2026,
      uid: 'user1',
      idempotencyKey: 'idem_key_1',
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('CLOSED');
    expect(res.closing_entry_ids).toHaveLength(1);
    expect(res.carryforward_entry_id).toBeDefined();

    const fiscalDoc = store.get('Companies/CO1/FiscalYears/2026');
    expect(fiscalDoc.status).toBe('CLOSED');
    expect(fiscalDoc.closed_by).toBe('user1');

    for (let m = 1; m <= 12; m++) {
      const ym = `2026-${String(m).padStart(2, '0')}`;
      expect(store.get(`Companies/CO1/AccountingLocks/${ym}`).locked).toBe(true);
    }
  });

  it('동일한 멱등키로 재요청 시 추가 전표 생성 없이 이전 응답을 반환(replay)한다', async () => {
    seedHealthyYear();

    const first = await executeYearClose(mockDb, {
      company_code: 'CO1',
      year: 2026,
      uid: 'user1',
      idempotencyKey: 'idem_key_replay',
    });

    const second = await executeYearClose(mockDb, {
      company_code: 'CO1',
      year: 2026,
      uid: 'user1',
      idempotencyKey: 'idem_key_replay',
    });

    expect(second.status).toBe('CLOSED');
    expect(second.closing_entry_ids).toEqual(first.closing_entry_ids);
    expect(second.carryforward_entry_id).toBe(first.carryforward_entry_id);
  });

  it('점검표 미통과 시 ChecklistFailedError를 던진다', async () => {
    store.set('Companies/CO1/JournalEntries/j1', {
      date: '2026-03-01',
      status: 'DRAFT',
      lines: [{ account_code: '101', debit: 100, credit: 0 }],
    });

    await expect(
      executeYearClose(mockDb, {
        company_code: 'CO1',
        year: 2026,
        uid: 'user1',
        idempotencyKey: 'idem_key_fail',
      })
    ).rejects.toThrow(ChecklistFailedError);
  });
});
