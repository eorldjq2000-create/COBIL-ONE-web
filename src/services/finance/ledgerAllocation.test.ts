import { describe, it, expect, beforeEach } from 'vitest';
import { createLedgerAllocations, voidLedgerAllocation, LedgerAllocationError } from './ledgerAllocation';
import type { Firestore } from 'firebase-admin/firestore';

function assertNoUndefined(obj: unknown): void {
  if (obj === undefined) throw new Error('Cannot use undefined as a Firestore value');
  if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) assertNoUndefined(v);
  }
}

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
              get: async () => ({ id: subId, exists: store.has(path), data: () => store.get(path) }),
            };
          },
        }),
      }),
    }),
    runTransaction: async <T>(updateFunction: (tx: unknown) => Promise<T>): Promise<T> => {
      let hasWritten = false;
      const pendingSets: { path: string; data: unknown }[] = [];
      const pendingUpdates: { path: string; data: unknown }[] = [];

      const tx = {
        get: async (ref: { path: string; id: string }) => {
          if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
          return { id: ref.id, exists: store.has(ref.path), data: () => store.get(ref.path) };
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          hasWritten = true;
          assertNoUndefined(data);
          pendingSets.push({ path: ref.path, data });
        },
        update: (ref: { path: string }, data: Record<string, unknown>) => {
          hasWritten = true;
          assertNoUndefined(data);
          pendingUpdates.push({ path: ref.path, data });
        },
      };

      const result = await updateFunction(tx);
      for (const s of pendingSets) { committedSets.push(s); store.set(s.path, { ...(s.data as Record<string, unknown>) }); }
      for (const u of pendingUpdates) {
        committedUpdates.push(u);
        store.set(u.path, { ...(store.get(u.path) || {}), ...(u.data as Record<string, unknown>) });
      }
      return result;
    },
  };
  return mockDb;
}

describe('ledgerAllocation service', () => {
  const cc = 'COMP_1';
  const uid = 'usr_1';
  let mockDb: ReturnType<typeof createMockFirestore>;

  beforeEach(() => {
    mockDb = createMockFirestore({
      [`Companies/${cc}/clientReceivables/SALE_1`]: {
        client_id: 'c1', type: 'SALE', amount: 100000, allocated_amount: 0, account_code: '108',
      },
      [`Companies/${cc}/clientReceivables/COL_1`]: {
        client_id: 'c1', type: 'COLLECTION', amount: -60000, allocated_amount: 0, account_code: '108',
      },
      [`Companies/${cc}/clientReceivables/SALE_DIFF_CLIENT`]: {
        client_id: 'c2', type: 'SALE', amount: 50000, allocated_amount: 0, account_code: '108',
      },
      [`Companies/${cc}/supplierPayables/PUR_251`]: {
        supplier_id: 's1', type: 'PURCHASE', amount: 70000, allocated_amount: 0, account_code: '251',
      },
      [`Companies/${cc}/supplierPayables/PAY_253`]: {
        supplier_id: 's1', type: 'PAYMENT', amount: -70000, allocated_amount: 0, account_code: '253',
      },
      [`Companies/${cc}/supplierPayables/PAY_251`]: {
        supplier_id: 's1', type: 'PAYMENT', amount: -70000, allocated_amount: 0, account_code: '251',
      },
    });
  });

  it('부분 반제 및 불변식: 10만 매출에 6만 수금 반제 시 allocated가 6만으로 갱신된다', async () => {
    const res = await createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-001', {
      side: 'AR', pairs: [{ debit_ref: 'SALE_1', credit_ref: 'COL_1', amount: 60000 }],
    });
    expect(res.success).toBe(true);
    expect(res.idempotent).toBe(false);

    const sale = mockDb._store.get(`Companies/${cc}/clientReceivables/SALE_1`);
    const col = mockDb._store.get(`Companies/${cc}/clientReceivables/COL_1`);
    const alloc = mockDb._store.get(`Companies/${cc}/LedgerAllocations/AL_idem-alloc-001_0`);

    expect(sale?.allocated_amount).toBe(60000);
    expect(col?.allocated_amount).toBe(60000);
    expect(alloc?.status).toBe('ACTIVE');

    expect(sale?.amount).toBe(100000);
    expect(col?.amount).toBe(-60000);
    expect(sale?.allocated_amount).toBeLessThanOrEqual(Math.abs(Number(sale?.amount)));
  });

  it('누적 초과 실패: 잔여액 초과 시 400 반환 및 모든 set/update 0회', async () => {
    await expect(
      createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-002', {
        side: 'AR', pairs: [{ debit_ref: 'SALE_1', credit_ref: 'COL_1', amount: 70000 }],
      })
    ).rejects.toThrow(LedgerAllocationError);

    expect(mockDb._committedSets.length).toBe(0);
    expect(mockDb._committedUpdates.length).toBe(0);
  });

  it('다른 거래처 반제 실패: CLIENT_MISMATCH 및 set/update 0회', async () => {
    await expect(
      createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-003', {
        side: 'AR', pairs: [{ debit_ref: 'SALE_DIFF_CLIENT', credit_ref: 'COL_1', amount: 10000 }],
      })
    ).rejects.toThrow(LedgerAllocationError);

    expect(mockDb._committedSets.length).toBe(0);
    expect(mockDb._committedUpdates.length).toBe(0);
  });

  it('AP 251↔253 계정 불일치 실패: ACCOUNT_MISMATCH 및 set/update 0회', async () => {
    await expect(
      createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-004', {
        side: 'AP', pairs: [{ debit_ref: 'PUR_251', credit_ref: 'PAY_253', amount: 50000 }],
      })
    ).rejects.toThrow();

    expect(mockDb._committedSets.length).toBe(0);
    expect(mockDb._committedUpdates.length).toBe(0);
  });

  it('멱등성: 동일 키 다른 본문 409 실패(set/update 0회), 동일 키 동일 본문 200 반환', async () => {
    const p1 = [{ debit_ref: 'PUR_251', credit_ref: 'PAY_251', amount: 30000 }];
    const first = await createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-005', {
      side: 'AP', pairs: p1,
    });
    expect(first.success).toBe(true);
    expect(first.idempotent).toBe(false);

    const committedSetsCount = mockDb._committedSets.length;
    const committedUpdatesCount = mockDb._committedUpdates.length;

    await expect(
      createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-005', {
        side: 'AP', pairs: [{ debit_ref: 'PUR_251', credit_ref: 'PAY_251', amount: 40000 }],
      })
    ).rejects.toThrow(LedgerAllocationError);

    expect(mockDb._committedSets.length).toBe(committedSetsCount);
    expect(mockDb._committedUpdates.length).toBe(committedUpdatesCount);

    const second = await createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-005', {
      side: 'AP', pairs: p1,
    });
    expect(second.idempotent).toBe(true);
  });

  it('해제 후 재반제: void 실행 시 원장 allocated가 차감되고 다시 반제할 수 있다', async () => {
    await createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-006', {
      side: 'AR', pairs: [{ debit_ref: 'SALE_1', credit_ref: 'COL_1', amount: 50000 }],
    });
    expect(mockDb._store.get(`Companies/${cc}/clientReceivables/SALE_1`)?.allocated_amount).toBe(50000);

    const voidRes = await voidLedgerAllocation(
      mockDb as unknown as Firestore, cc, uid, 'AL_idem-alloc-006_0', '잘못된 반제 취소'
    );
    expect(voidRes.status).toBe('VOID');
    expect(mockDb._store.get(`Companies/${cc}/clientReceivables/SALE_1`)?.allocated_amount).toBe(0);
    expect(mockDb._store.get(`Companies/${cc}/clientReceivables/COL_1`)?.allocated_amount).toBe(0);

    const reRes = await createLedgerAllocations(mockDb as unknown as Firestore, cc, uid, 'idem-alloc-007', {
      side: 'AR', pairs: [{ debit_ref: 'SALE_1', credit_ref: 'COL_1', amount: 50000 }],
    });
    expect(reRes.success).toBe(true);
  });
});
