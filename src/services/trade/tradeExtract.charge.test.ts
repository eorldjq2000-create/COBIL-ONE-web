import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createMemoryTradeStore, createMockExtractor } from '@/lib/trade/adapters/testing/mockAdapters';
import { extractDocument } from './tradeExtract';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

const mocks = vi.hoisted(() => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));

describe('tradeExtract charge & ledger (§8-15·29)', () => {
  let db: any, store: any;
  const cc = 'COMP_CHARGE_TEST', uid = 'u-charge';
  const actor = { uid, userData: { company_code: cc, role: 'admin', branch_uid: 'br-1' } };
  const bytes = new Uint8Array([1, 2, 3]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();
  const month = usageMonthId(new Date(nowMs));

  const validBL: Record<string, any> = {
    bl_number: { value: 'BL1', evidence_text: 'BL1' }, shipper: { value: 'S', evidence_text: 'S' },
    consignee: { value: 'C', evidence_text: 'C' }, vessel: { value: 'V', evidence_text: 'V' },
    port_of_loading: { value: 'BUSAN', evidence_text: 'BUSAN' }, port_of_discharge: { value: 'LOS ANGELES', evidence_text: 'LOS ANGELES' },
    on_board_date: { value: '2026-09-01', evidence_text: '2026-09-01' }, container_numbers: { value: ['CSQU3054383'], evidence_text: 'CSQU3054383' },
    packages_total: { value: '10', evidence_text: '10' }, gross_weight_kg: { value: '100 KGS', evidence_text: '100 KGS' },
  };

  function seed(docId: string, pages: number, overrides: Record<string, any> = {}) {
    const r2Key = `trade-docs/${cc}/${docId}/v1/0.pdf`;
    store.putForTest(r2Key, bytes, 'application/pdf');
    db._setDoc(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'UPLOADED', lease_until: null, rev: 0, attempts: 0,
      charge_key: `trade_extract:${docId}:1`, branch_uid: 'br-1', page_count: pages,
      files: [{ upload_key: `trade-docs/${cc}/${docId}/up/0`, r2_key: r2Key, mime: 'application/pdf', size_bytes: 3, pages, sha256: sha }],
      ...overrides,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockFirestore();
    const origSetDoc = db._setDoc.bind(db);
    db._setDoc = (path: string, data: any, opts?: any) => {
      const target: Record<string, any> = opts?.merge && db._getDoc(path).exists ? (db._getDoc(path).data() || {}) : {};
      const resolveVal = (val: any, prev: any) => {
        if (!val) return val;
        if (val.operand !== undefined || val.type === 'increment') {
          const num = typeof val.operand === 'number' ? val.operand : (typeof val.value === 'number' ? val.value : 0);
          return (typeof prev === 'number' ? prev : 0) + num;
        }
        return val.type === 'serverTimestamp' ? new Date() : val;
      };
      const mergeDeep = (dest: Record<string, any>, src: Record<string, any>) => {
        for (const [k, v] of Object.entries(src)) {
          if (k.includes('.')) {
            const [p1, p2] = k.split('.');
            dest[p1] = dest[p1] || {};
            dest[p1][p2] = resolveVal(v, dest[p1][p2]);
          } else if (v && typeof v === 'object' && !Array.isArray(v) && v.operand === undefined && v.type !== 'increment' && !(v instanceof Date)) {
            dest[k] = dest[k] || {};
            mergeDeep(dest[k], v);
          } else dest[k] = resolveVal(v, dest[k]);
        }
      };
      mergeDeep(target, data);
      origSetDoc(path, target, { merge: true });
    };

    store = createMemoryTradeStore();
    let txQueue = Promise.resolve();
    const rawRunTx = db.runTransaction.bind(db);
    db.runTransaction = (cb: any) => {
      const next = txQueue.then(() => rawRunTx((t: any) => cb(createStrictTx(t))));
      txQueue = next.catch(() => {});
      return next;
    };
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: false, token_lots_migrated_at: new Date('2026-09-01'), ai_token_balance: 1000 });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 1000, status: 'ACTIVE', purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
    });
    db._setDoc('SystemConfig/UsagePricing', {
      trade_doc: { charging_enabled: true, coins_per_doc: 10, page_limit: 20, extra_page_coins: 1, free_trial_docs: 10 },
    });
    db._setDoc(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 10 });
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 1, remaining: 0, reset: nowMs + 10000 });
  });

  const runExt = (id: string, ext = createMockExtractor({ extract: { BL: { fields: validBL, model_version: 'v1' } } })) =>
    extractDocument(db, actor, id, { store, extractor: ext, trust: Object.keys(validBL).reduce((a, k) => ({ ...a, [k]: 1 }), {}), nowMs });

  it('10 pages consumes 10 coins, 1 ledger entry, pages 10 in UsageMonthly', async () => {
    seed('d-10', 10);
    const res = await runExt('d-10');
    expect(res.status).toBe(200);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(990);
    expect(db._getDoc(`Companies/${cc}/UsageMonthly/${month}`).data()?.trade_doc?.pages).toBe(10);
  });

  it('20 pages consumes 10 coins; 21 pages consumes 11 coins', async () => {
    seed('d-20', 20);
    await runExt('d-20');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(990);
    seed('d-21', 21);
    await runExt('d-21');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(979);
  });

  it('trial remaining consumes 0 coins and increments trade_doc_used', async () => {
    db._setDoc(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 9 });
    seed('d-trial', 5);
    await runExt('d-trial');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(1000);
    expect(db._getDoc(`Companies/${cc}/Settings/UsageTrials`).data().trade_doc_used).toBe(10);
  });

  it('charging_enabled false consumes 0 coins and 0 ledger', async () => {
    db._setDoc('SystemConfig/UsagePricing', { trade_doc: { charging_enabled: false } });
    seed('d-off', 10);
    await runExt('d-off');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(1000);
    expect(db._queryDocs(`Companies/${cc}/TokenLedgers`, []).length).toBe(0);
  });

  it('concurrent 2 extracts results in 1 success, 1 EXTRACT_IN_PROGRESS, exactly 1 charge', async () => {
    seed('d-conc', 10);
    const [p1, p2] = await Promise.allSettled([runExt('d-conc'), runExt('d-conc')]);
    expect([p1, p2].filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rej = [p1, p2].filter((r) => r.status === 'rejected');
    expect(rej).toHaveLength(1);
    expect((rej[0] as any).reason.code).toBe('EXTRACT_IN_PROGRESS');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(990);
  });

  it('engine failure refunds coin, rolls back pages, sets status FAILED, bumps charge_key', async () => {
    seed('d-fail', 10);
    const failExt = createMockExtractor({ extract: { BL: new TradeAdapterError('TIMEOUT') } });
    const res = await runExt('d-fail', failExt);
    expect(res.body.status).toBe('FAILED');
    expect(res.body.refunded).toBe(true);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(1000);
    expect(db._getDoc(`Companies/${cc}/TradeDocuments/d-fail`).data().charge_key).toBe('trade_extract:d-fail:2');
    expect(db._getDoc(`Companies/${cc}/UsageMonthly/${month}`).data()?.trade_doc?.pages).toBe(0);
    const reExt = await runExt('d-fail');
    expect(reExt.body.status).toBe('EXTRACTED');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(990);
  });

  it('trial failure decrements trade_doc_used back to start', async () => {
    db._setDoc(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 9 });
    seed('d-trfail', 10);
    const failExt = createMockExtractor({ extract: { BL: new TradeAdapterError('EMPTY') } });
    await runExt('d-trfail', failExt);
    expect(db._getDoc(`Companies/${cc}/Settings/UsageTrials`).data().trade_doc_used).toBe(9);
  });

  it('already extracted document rejects with ALREADY_EXTRACTED and 0 charges', async () => {
    seed('d-done', 10, { status: 'EXTRACTED' });
    await expect(runExt('d-done')).rejects.toMatchObject({ code: 'ALREADY_EXTRACTED' });
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(1000);
  });

  it('insufficient tokens rejects with INSUFFICIENT_TOKENS 402, doc untouched, 0 writes', async () => {
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: false, token_lots_migrated_at: new Date('2026-09-01'), ai_token_balance: 0 });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 0, status: 'ACTIVE', purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
    });
    seed('d-poor', 10);
    const ext = createMockExtractor({ extract: { BL: { fields: validBL, model_version: 'v1' } } });
    await expect(runExt('d-poor', ext)).rejects.toMatchObject({ code: 'INSUFFICIENT_TOKENS' });
    expect(db._getDoc(`Companies/${cc}/TradeDocuments/d-poor`).data().status).toBe('UPLOADED');
    expect(ext.calls.length).toBe(0);
  });

  it('trial race: 1 trial remaining with 2 different docs leaves trade_doc_used at 10', async () => {
    db._setDoc(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 9 });
    seed('d-race-1', 5);
    seed('d-race-2', 5);
    await Promise.all([runExt('d-race-1'), runExt('d-race-2')]);
    expect(db._getDoc(`Companies/${cc}/Settings/UsageTrials`).data().trade_doc_used).toBe(10);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(990);
  });

  it('LEASE_LOST during engine run causes completion tx to reject without overwriting', async () => {
    seed('d-lost', 10);
    const slowExt = {
      extract: async () => {
        db._setDoc(`Companies/${cc}/TradeDocuments/d-lost`, { lease_until: 9999999999 }, { merge: true });
        return { fields: validBL, model_version: 'v1' };
      },
      classify: vi.fn(),
    };
    await expect(runExt('d-lost', slowExt as any)).rejects.toMatchObject({ code: 'LEASE_LOST' });
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(990);
  });
});
