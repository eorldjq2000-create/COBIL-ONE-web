import { describe, it, expect, beforeEach } from 'vitest';
import {
  processManualLedger,
  ManualLedgerError,
} from './manualLedger';
import type { Firestore } from 'firebase-admin/firestore';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { StrictDateError } from '@/lib/finance/strictDate';

function createMockFirestore(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(initialDocs)) store.set(k, { ...v });
  const committedSets: { path: string; data: unknown }[] = [];
  const committedUpdates: { path: string; data: unknown }[] = [];

  const mockDb = {
    _store: store, _committedSets: committedSets, _committedUpdates: committedUpdates,
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          doc: (subId: string) => {
            const path = `${col}/${docId}/${subCol}/${subId}`;
            return {
              id: subId, path,
              get: async () => ({
                id: subId, exists: store.has(path),
                data: () => store.get(path) ? { ...store.get(path) } : undefined,
              }),
            };
          },
        }),
      }),
    }),
    runTransaction: async <T>(updateFunction: (tx: unknown) => Promise<T>): Promise<T> => {
      const pendingSets: { path: string; data: unknown }[] = [];
      const pendingUpdates: { path: string; data: unknown }[] = [];

      const tx = {
        get: async (ref: { path: string; id: string }) => ({
          id: ref.id, exists: store.has(ref.path),
          data: () => store.get(ref.path) ? { ...store.get(ref.path) } : undefined,
        }),
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          pendingSets.push({ path: ref.path, data });
        },
        update: (ref: { path: string }, data: Record<string, unknown>) => {
          pendingUpdates.push({ path: ref.path, data });
        },
      };

      const result = await updateFunction(tx);
      // 트랜잭션 정상 종료 시에만 실제 커밋
      for (const s of pendingSets) {
        committedSets.push(s);
        store.set(s.path, { ...(s.data as Record<string, unknown>) });
      }
      for (const u of pendingUpdates) {
        committedUpdates.push(u);
        store.set(u.path, { ...(store.get(u.path) || {}), ...(u.data as Record<string, unknown>) });
      }
      return result;
    },
  };
  return mockDb;
}

describe('manualLedger service', () => {
  const cc = 'COMP_MANUAL';
  const otherCc = 'COMP_OTHER';
  const uid = 'user_acc_1';
  const validKey = 'idem-manual-key-001';
  let mockDb: ReturnType<typeof createMockFirestore>;

  beforeEach(() => {
    mockDb = createMockFirestore({
      [`Companies/${cc}/Clients/client_valid`]: {
        client_name: '정상고객', company_code: cc, credit_limit: 0,
      },
      [`Companies/${otherCc}/Clients/client_other`]: {
        client_name: '타사고객', company_code: otherCc, credit_limit: 0,
      },
      [`Companies/${cc}/AccountingLocks/2026-08`]: {
        locked: true,
      },
    });
  });

  it('전표+원장 한 트랜잭션: 수기 매출(SALE) 등록 시 원장과 전표가 함께 생성된다', async () => {
    const res = await processManualLedger(mockDb as unknown as Firestore, cc, uid, validKey, {
      side: 'AR', kind: 'SALE', client_id: 'client_valid', amount: 50000,
      date: '2026-10-01', memo: '수기 매출 건',
    });

    expect(res.idempotent).toBe(false);
    expect(res.journal_id).toBe(`JOURNAL_MAN_${validKey}`);

    const hasLedger = mockDb._committedSets.some(s => s.path.includes('clientReceivables/MAN_'));
    const hasJournal = mockDb._committedSets.some(s => s.path.includes('JournalEntries/JOURNAL_MAN_'));
    expect(hasLedger).toBe(true);
    expect(hasJournal).toBe(true);
  });

  it('OPENING 은 전표 0: 기초잔액(OPENING_AR) 등록 시 전표는 생성되지 않는다', async () => {
    const opnKey = 'idem-opening-key-002';
    const res = await processManualLedger(mockDb as unknown as Firestore, cc, uid, opnKey, {
      side: 'AR', kind: 'OPENING_AR', client_id: 'client_valid', amount: 120000,
      date: '2026-10-01', memo: '기초잔액',
    });

    expect(res.idempotent).toBe(false);
    expect(res.journal_id).toBeNull();

    const journalWrites = mockDb._committedSets.filter(s => s.path.includes('JournalEntries/'));
    expect(journalWrites.length).toBe(0);
    const hasOpeningLedger = mockDb._committedSets.some(s => s.path.includes('clientReceivables/OPN_'));
    expect(hasOpeningLedger).toBe(true);
  });

  it('잠긴 달 409 및 쓰기 0: 마감된 월에 등록 시도 시 409 및 쓰기 0회', async () => {
    await expect(
      processManualLedger(mockDb as unknown as Firestore, cc, uid, 'idem-lock-test-003', {
        side: 'AP', kind: 'PURCHASE', client_id: 'client_valid', amount: 30000,
        date: '2026-08-15',
      })
    ).rejects.toThrow(AccountingMonthLockedError);

    expect(mockDb._committedSets.length).toBe(0);
    expect(mockDb._committedUpdates.length).toBe(0);
  });

  it('같은 키 다른 본문 409: 동일 멱등키에 다른 요청 본문 전송 시 409 및 쓰기 0회', async () => {
    await processManualLedger(mockDb as unknown as Firestore, cc, uid, 'idem-same-key-004', {
      side: 'AR', kind: 'SALE', client_id: 'client_valid', amount: 10000, date: '2026-10-01',
    });
    const writeCountBefore = mockDb._committedSets.length;

    await expect(
      processManualLedger(mockDb as unknown as Firestore, cc, uid, 'idem-same-key-004', {
        side: 'AR', kind: 'SALE', client_id: 'client_valid', amount: 20000, date: '2026-10-01',
      })
    ).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });

    expect(mockDb._committedSets.length).toBe(writeCountBefore);
    expect(mockDb._committedUpdates.length).toBe(0);
  });

  it('잘못된 날짜 400: 2026-02-31 입력 시 StrictDateError 400 및 쓰기 0회', async () => {
    await expect(
      processManualLedger(mockDb as unknown as Firestore, cc, uid, 'idem-date-test-005', {
        side: 'AR', kind: 'SALE', client_id: 'client_valid', amount: 10000, date: '2026-02-31',
      })
    ).rejects.toThrow(StrictDateError);

    expect(mockDb._committedSets.length).toBe(0);
    expect(mockDb._committedUpdates.length).toBe(0);
  });

  it('다른 회사 client 404: 타 회사 거래처 ID 입력 시 404 및 쓰기 0회', async () => {
    await expect(
      processManualLedger(mockDb as unknown as Firestore, cc, uid, 'idem-client-test-006', {
        side: 'AR', kind: 'SALE', client_id: 'client_other', amount: 10000, date: '2026-10-01',
      })
    ).rejects.toMatchObject({ status: 404, code: 'CLIENT_NOT_FOUND' });

    expect(mockDb._committedSets.length).toBe(0);
    expect(mockDb._committedUpdates.length).toBe(0);
  });
});
