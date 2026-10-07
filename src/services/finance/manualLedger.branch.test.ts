import { describe, it, expect, beforeEach } from 'vitest';
import { processManualLedger } from './manualLedger';
import type { Firestore } from 'firebase-admin/firestore';

function createMockFirestore(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(initialDocs)) store.set(k, { ...v });
  const committedSets: { path: string; data: any }[] = [];

  return {
    _store: store,
    _committedSets: committedSets,
    collection: (col: string) => ({
      doc: (id: string) => {
        if (col === 'Users') {
          return { get: async () => ({ exists: store.has(`Users/${id}`), data: () => store.get(`Users/${id}`) }) };
        }
        return {
          collection: (subCol: string) => ({
            doc: (subId: string) => {
              const path = `${col}/${id}/${subCol}/${subId}`;
              return { id: subId, path, get: async () => ({ id: subId, exists: store.has(path), data: () => store.get(path) }) };
            },
          }),
        };
      },
    }),
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const pending: { path: string; data: any }[] = [];
      const tx = {
        get: async (r: { path: string; id: string }) => ({ id: r.id, exists: store.has(r.path), data: () => store.get(r.path) }),
        set: (r: { path: string }, d: any) => pending.push({ path: r.path, data: d }),
      };
      const res = await fn(tx);
      for (const p of pending) {
        committedSets.push(p);
        store.set(p.path, p.data);
      }
      return res;
    },
  };
}

describe('processManualLedger branch_uid 격리 (BR-D2)', () => {
  const companyCode = 'COMP_TEST';
  let db: any;

  beforeEach(() => {
    db = createMockFirestore({
      'Companies/COMP_TEST/Clients/client_1': { company_code: companyCode, client_name: '고객사A' },
      'Users/u-b1': { branch_uid: 'B1' },
      'Users/u-nohq': {},
    });
  });

  const baseInput = {
    side: 'AR' as const, kind: 'SALE' as const, client_id: 'client_1',
    amount: 100000, date: '2026-10-01', memo: '매출 전표',
  };

  it('(a) 작성자 Users branch_uid B1 → clientReceivables & JournalEntries branch_uid B1', async () => {
    await processManualLedger(db as unknown as Firestore, companyCode, 'u-b1', 'idem_key_0001', baseInput);
    const rec = db._committedSets.find((s: any) => s.path.includes('clientReceivables'));
    const jnl = db._committedSets.find((s: any) => s.path.includes('JournalEntries'));
    expect(rec).toBeDefined();
    expect(jnl).toBeDefined();
    expect(rec.data.branch_uid).toBe('B1');
    expect(jnl.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    await processManualLedger(db as unknown as Firestore, companyCode, 'u-nohq', 'idem_key_0002', baseInput);
    const rec = db._committedSets.find((s: any) => s.path.includes('clientReceivables'));
    const jnl = db._committedSets.find((s: any) => s.path.includes('JournalEntries'));
    expect(rec.data.branch_uid).toBe('HQ');
    expect(jnl.data.branch_uid).toBe('HQ');
  });

  it('(c) input 에 임의의 branch_uid 전달되어도 actor branch_uid 유지', async () => {
    const forgedInput = { ...baseInput, branch_uid: 'FORGED' } as any;
    await processManualLedger(db as unknown as Firestore, companyCode, 'u-b1', 'idem_key_0003', forgedInput);
    const rec = db._committedSets.find((s: any) => s.path.includes('clientReceivables'));
    const jnl = db._committedSets.find((s: any) => s.path.includes('JournalEntries'));
    expect(rec.data.branch_uid).toBe('B1');
    expect(jnl.data.branch_uid).toBe('B1');
  });

  it('(d) actorOrBranch 직접 전달 시 그 지점 반영', async () => {
    await processManualLedger(db as unknown as Firestore, companyCode, 'u-b1', 'idem_key_0004', baseInput, { branch_uid: 'BRANCH_CUSTOM' });
    const rec = db._committedSets.find((s: any) => s.path.includes('clientReceivables'));
    const jnl = db._committedSets.find((s: any) => s.path.includes('JournalEntries'));
    expect(rec.data.branch_uid).toBe('BRANCH_CUSTOM');
    expect(jnl.data.branch_uid).toBe('BRANCH_CUSTOM');
  });

  it('(f) 유효성 오류(음수 금액) 시 쓰기 0', async () => {
    const invalidInput = { ...baseInput, amount: -50000 };
    await expect(processManualLedger(db as unknown as Firestore, companyCode, 'u-b1', 'idem_key_0005', invalidInput)).rejects.toThrow();
    expect(db._committedSets).toHaveLength(0);
  });

  it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
    await processManualLedger(db as unknown as Firestore, companyCode, 'u-b1', 'idem_key_0006', baseInput);
    const rec = db._committedSets.find((s: any) => s.path.includes('clientReceivables')).data;
    const jnl = db._committedSets.find((s: any) => s.path.includes('JournalEntries')).data;

    expect(rec).toMatchObject({ type: 'SALE', amount: 100000, client_id: 'client_1', branch_uid: 'B1' });
    expect(jnl).toMatchObject({ type: 'MANUAL', total_amount: 100000, status: 'POSTED', source: 'MANUAL_LEDGER', branch_uid: 'B1' });

    const recKeys = Object.keys(rec);
    const jnlKeys = Object.keys(jnl);
    expect(recKeys[recKeys.length - 1]).toBe('branch_uid');
    expect(jnlKeys[jnlKeys.length - 1]).toBe('branch_uid');
  });
});
