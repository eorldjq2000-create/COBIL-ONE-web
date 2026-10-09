import { describe, it, expect } from 'vitest';
import { execSync } from 'child_process';
import { previewReconcile, commitReconcile } from './lotReconcile';

function createMockDb(store: {
  item?: any;
  lots?: any[];
  keys?: Map<string, any>;
}, writes: any[] = []) {
  const itemRef = {
    id: 'I1',
    path: 'Companies/CC/Lists/W1/Items/I1',
    get: async () => ({ exists: Boolean(store.item), data: () => store.item }),
  };

  const getLotsQuery = () => ({
    get: async () => ({
      docs: (store.lots || []).map((l: any, i: number) => ({ id: l.id || `L${i}`, data: () => l })),
    }),
  });

  const getSubCol = (subName: string) => ({
    doc: (subId?: string) => {
      if (subName === 'LotMoveKeys') {
        const kId = subId || 'k1';
        return {
          id: kId,
          path: `Companies/CC/LotMoveKeys/${kId}`,
          get: async () => ({ exists: Boolean(store.keys?.has(kId)), data: () => store.keys?.get(kId) }),
        };
      }
      if (subName === 'Items') return itemRef;
      return {
        id: subId || 'doc1',
        path: `Companies/CC/${subName}/${subId || 'doc1'}`,
        collection: () => ({ doc: () => itemRef }),
      };
    },
    where: () => ({
      where: () => ({
        limit: () => getLotsQuery(),
        get: () => getLotsQuery().get(),
      }),
    }),
  });

  return {
    collection: () => ({
      doc: () => ({
        collection: (subName: string) => getSubCol(subName),
      }),
    }),
    runTransaction: async (cb: any) => cb({
      get: async (target: any) => {
        if (target?.get) return target.get();
        if (target === itemRef) return { exists: Boolean(store.item), data: () => store.item };
        if (target?.path?.includes('LotMoveKeys')) {
          const kId = target.id;
          return { exists: Boolean(store.keys?.has(kId)), data: () => store.keys?.get(kId) };
        }
        return getLotsQuery().get();
      },
      update: (ref: any, data: any) => writes.push({ type: 'update', path: ref?.path || ref?.id, data }),
      set: (ref: any, data: any) => writes.push({ type: 'set', path: ref?.path || ref?.id, data }),
    }),
  };
}

describe('lotReconcile service', () => {
  it('미리보기 needs_corrections 경계 sigma=quantity·+1', async () => {
    const dbEq = createMockDb({
      item: { quantity: 10, lot_assigned_qty: 10 },
      lots: [{ id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true }],
    });
    const resEqual = await previewReconcile(dbEq, 'CC', 'W1', 'I1');
    expect(resEqual.needs_corrections).toBe(false);
    expect(resEqual.sigma).toBe(10);

    const dbOver = createMockDb({
      item: { quantity: 10, lot_assigned_qty: 10 },
      lots: [{ id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 11, is_open: true }],
    });
    const resOver = await previewReconcile(dbOver, 'CC', 'W1', 'I1');
    expect(resOver.needs_corrections).toBe(true);
    expect(resOver.sigma).toBe(11);
  });

  it('1001개 LOT 조회 시 400 TOO_MANY_LOTS 예외', async () => {
    const lots = Array.from({ length: 1001 }, (_, i) => ({ id: `L${i}`, lot_scheme: 'V2' }));
    const db = createMockDb({ item: { quantity: 10 }, lots });
    await expect(previewReconcile(db, 'CC', 'W1', 'I1')).rejects.toThrow('TOO_MANY_LOTS');
  });

  it('복구 성공 → 플래그 false·LotMovements RECONCILE 1·감사 1', async () => {
    const writes: any[] = [];
    const item = { quantity: 100, lot_assigned_qty: 50, lot_counter_mismatch: true };
    const lots = [{ id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 30, is_open: true, hold_qty: 0 }];
    const db = createMockDb({ item, lots, keys: new Map() }, writes);

    const auth = { uid: 'u1', role: 'admin', company_code: 'CC' };
    const res = await commitReconcile(db, auth, {
      list_id: 'W1', item_id: 'I1', reason: '카운터 대사', idem_key: 'k1',
      corrections: [{ lot_id: 'L1', new_remaining: 30 }],
    });

    expect(res.success).toBe(true);
    const itemUpdate = writes.find(w => w.data?.lot_counter_mismatch === false);
    expect(itemUpdate).toBeDefined();
    expect(itemUpdate?.data?.lot_assigned_qty).toBe(30);

    const mvSet = writes.find(w => w.data?.type === 'RECONCILE');
    expect(mvSet).toBeDefined();

    const auditSet = writes.find(w => w.data?.module === 'INVENTORY_LOT_RECONCILE');
    expect(auditSet).toBeDefined();
  });

  it('검증 실패 → 409·쓰기 0·플래그 유지', async () => {
    const writes: any[] = [];
    const item = { quantity: 10, lot_assigned_qty: 5, lot_counter_mismatch: true };
    const lots = [{ id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 5, is_open: true, hold_qty: 0 }];
    const db = createMockDb({ item, lots, keys: new Map() }, writes);

    const auth = { uid: 'u1', role: 'admin', company_code: 'CC' };
    await expect(commitReconcile(db, auth, {
      list_id: 'W1', item_id: 'I1', reason: '초과 대사', idem_key: 'k2',
      corrections: [{ lot_id: 'L1', new_remaining: 100 }], // 100 > quantity 10
    })).rejects.toMatchObject({ status: 409, code: 'RECONCILE_INVALID' });

    expect(writes.length).toBe(0);
    expect(item.lot_counter_mismatch).toBe(true);
  });

  it('같은 키 재요청 이전 결과·추가 쓰기 0 & 다른 본문 409', async () => {
    const cachedResult = { success: true, patch: { lot_counter_mismatch: false } };
    const cachedRecord = {
      list_id: 'W1', item_id: 'I1', reason: '대사 사유', corrections: [], result: cachedResult,
    };
    const keys = new Map<string, any>();
    keys.set('k_cached', cachedRecord);

    const writes: any[] = [];
    const db = createMockDb({ item: { quantity: 10 }, lots: [], keys }, writes);

    const auth = { uid: 'u1', role: 'master', company_code: 'CC' };
    const resSame = await commitReconcile(db, auth, {
      list_id: 'W1', item_id: 'I1', reason: '대사 사유', corrections: [], idem_key: 'k_cached',
    });
    expect(resSame).toEqual(cachedResult);
    expect(writes.length).toBe(0);

    await expect(commitReconcile(db, auth, {
      list_id: 'W1', item_id: 'I1', reason: '다른 사유', corrections: [], idem_key: 'k_cached',
    })).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('scripts/lot-reconcile-dryrun.mjs 자격증명 없음 환경에서 exit 2 반환', () => {
    try {
      execSync('node scripts/lot-reconcile-dryrun.mjs', {
        env: { ...process.env, FIREBASE_CLIENT_EMAIL: '', FIREBASE_PRIVATE_KEY: '' },
        encoding: 'utf8',
      });
      expect.fail('Should have failed with exit 2');
    } catch (err: any) {
      expect(err.status).toBe(2);
      expect(err.stdout).toContain('자격증명 없음 — 실행 안 함');
    }
  });
});
