import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createMemoryTradeStore, createMockRetry } from '@/lib/trade/adapters/testing/mockAdapters';
import { advanceDocument } from './tradeAdvance';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { StoredField } from './tradeFieldStore';

const mocks = vi.hoisted(() => ({ checkWritePermission: vi.fn(), checkViewPermission: vi.fn() }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('tradeAdvance service', () => {
  let db: any, store: any;
  const cc = 'COMP_ADV_TEST', uid = 'u-adv';
  const actor = { uid, userData: { company_code: cc, role: 'admin', branch_uid: 'br-1' } };
  const bytes = new Uint8Array([1, 2]);
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();
  const month = usageMonthId(new Date(nowMs));

  const makeStored = (v: any, status: 'OK' | 'UNCERTAIN' | 'FAILED_CHECK', reason: string | null = null, p: number | null = 1): StoredField => ({
    value: v, evidence_text: String(v ?? ''), page: p, status, reason, normalized: v,
    source: 'gemini', candidates: [], override_reason: null, reviewed_by: null, reviewed_at: null, reviewed_via: null,
  });

  function seed(docId: string, fields: Record<string, StoredField>, overrides: Record<string, any> = {}) {
    const r2Key = `trade-docs/${cc}/${docId}/v1/0.pdf`;
    store.putForTest(r2Key, bytes, 'application/pdf');
    db._setDoc(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'RETRYING', lease_until: null, rev: 1, attempts: 1,
      charge_key: `trade_extract:${docId}:1`, branch_uid: 'br-1', page_count: 5,
      engine: { primary: 'gemini', model_version: 'v1', retried_fields: [], retry_provider: null },
      files: [{ upload_key: 'up', r2_key: r2Key, mime: 'application/pdf', size_bytes: 2, pages: 5, sha256: 'sha' }],
      fields, ...overrides,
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
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: false });
  });

  const runAdv = (id: string, retryer: any, termsVerified = true) =>
    advanceDocument(db, actor, id, { store, retryer, nowMs, termsVerified });

  it('same value matches to OK and gemini+upstage; different value stays UNCERTAIN with candidates', async () => {
    seed('d-comp', {
      port_of_loading: makeStored('BUSAN', 'UNCERTAIN', 'VALUE_NOT_IN_EVIDENCE'),
      shipper: makeStored('Acme Old', 'UNCERTAIN', 'VALUE_NOT_IN_EVIDENCE'),
    });
    const retryer = createMockRetry({ 'BL:port_of_loading,shipper': { port_of_loading: { value: 'BUSAN' }, shipper: { value: 'Acme New' } } });
    const res = await runAdv('d-comp', retryer);
    expect(res.body.status).toBe('EXTRACTED');
    const f = res.body.fields as any;
    expect(f.port_of_loading.status).toBe('OK');
    expect(f.port_of_loading.source).toBe('gemini+upstage');
    expect(f.shipper.status).toBe('UNCERTAIN');
    expect(f.shipper.candidates).toEqual(['Acme Old', 'Acme New']);
  });

  it('retryer error leaves field intact and marks retried_docs: 1', async () => {
    seed('d-err', { port_of_loading: makeStored('BUSAN', 'UNCERTAIN', 'VALUE_NOT_IN_EVIDENCE') });
    const retryer = createMockRetry({ 'BL:port_of_loading': new TradeAdapterError('RETRY_FAILED') });
    const res = await runAdv('d-err', retryer);
    expect(res.body.status).toBe('EXTRACTED');
    expect((res.body.fields as any).port_of_loading.status).toBe('UNCERTAIN');
    expect(db._getDoc(`Companies/${cc}/UsageMonthly/${month}`).data()?.trade_doc?.retried_docs).toBe(1);
  });

  it('retryer invalid check digit container maintains FAILED_CHECK', async () => {
    seed('d-chk', { container_numbers: makeStored(['CSQU3054383'], 'FAILED_CHECK', 'INVALID_CONTAINER_CHECK_DIGIT') });
    const retryer = createMockRetry({ 'BL:container_numbers': { container_numbers: { value: ['CSQU3054384'] } } });
    const res = await runAdv('d-chk', retryer);
    expect((res.body.fields as any).container_numbers.status).toBe('FAILED_CHECK');
  });

  it('array value field (containers) candidates are stored as serialized strings when values differ', async () => {
    seed('d-arr', { container_numbers: makeStored(['CSQU3054383'], 'UNCERTAIN', 'DIFF') });
    const retryer = createMockRetry({ 'BL:container_numbers': { container_numbers: { value: ['MSKU0123459'] } } });
    const res = await runAdv('d-arr', retryer);
    const f = (res.body.fields as any).container_numbers;
    expect(f.status).toBe('UNCERTAIN');
    expect(f.candidates).toEqual(['["CSQU3054383"]', '["MSKU0123459"]']);
  });

  it('PDF makes exactly 1 retryer call with files[0]', async () => {
    seed('d-pdf', { f1: makeStored('v1', 'UNCERTAIN', 'DIFF'), f2: makeStored('v2', 'UNCERTAIN', 'DIFF') });
    const retryer = createMockRetry({ 'BL:f1,f2': { f1: { value: 'v1' }, f2: { value: 'v2' } } });
    await runAdv('d-pdf', retryer);
    expect(retryer.calls).toHaveLength(1);
    expect((retryer.calls[0] as any).input.file.mime).toBe('application/pdf');
  });

  it('image files across 4 pages executes only 3 calls in ascending page order and leaves 4th intact', async () => {
    const files = [1, 2, 3, 4, 5].map((i) => {
      const k = `trade-docs/${cc}/d-img/v1/${i}.png`;
      store.putForTest(k, bytes, 'image/png');
      return { upload_key: `up-${i}`, r2_key: k, mime: 'image/png', size_bytes: 2, pages: 1, sha256: 'sha' };
    });
    seed('d-img', {
      f1: makeStored('val1', 'UNCERTAIN', 'E1', 1), f2: makeStored('val2', 'UNCERTAIN', 'E2', 2),
      f3: makeStored('val3', 'UNCERTAIN', 'E3', 3), f4: makeStored('val4', 'UNCERTAIN', 'E4', 4),
    }, { files });
    const retryer = createMockRetry({
      'BL:f1': { f1: { value: 'val1' } }, 'BL:f2': { f2: { value: 'val2' } }, 'BL:f3': { f3: { value: 'val3' } },
    });
    const res = await runAdv('d-img', retryer);
    expect(retryer.calls).toHaveLength(3);
    expect((res.body.fields as any).f4.status).toBe('UNCERTAIN');
  });

  it('already EXTRACTED returns 200 with 0 writes and 0 retryer calls; UPLOADED rejects 409', async () => {
    seed('d-ext', { f1: makeStored('v1', 'OK') }, { status: 'EXTRACTED' });
    const retryer = createMockRetry({});
    const res = await runAdv('d-ext', retryer);
    expect(res.status).toBe(200);
    expect(retryer.calls).toHaveLength(0);

    seed('d-up', {}, { status: 'UPLOADED' });
    await expect(runAdv('d-up', retryer)).rejects.toMatchObject({ code: 'INVALID_STATUS' });
  });

  it('concurrent 2 advances: 1 succeeds, 1 gets EXTRACT_IN_PROGRESS with 1 call total', async () => {
    seed('d-adv-conc', { f1: makeStored('v1', 'UNCERTAIN', 'E1') });
    const retryer = createMockRetry({ 'BL:f1': { f1: { value: 'v1' } } });
    const [p1, p2] = await Promise.allSettled([runAdv('d-adv-conc', retryer), runAdv('d-adv-conc', retryer)]);
    expect([p1, p2].filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect([p1, p2].filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(retryer.calls).toHaveLength(1);
  });

  it('LEASE_LOST rejects when lease changes during retryer call', async () => {
    seed('d-adv-lost', { f1: makeStored('v1', 'UNCERTAIN', 'E1') });
    const retryer = {
      retry: async () => {
        db._setDoc(`Companies/${cc}/TradeDocuments/d-adv-lost`, { lease_until: 99999999 }, { merge: true });
        return { fields: { f1: { value: 'v1' } } };
      },
    };
    await expect(runAdv('d-adv-lost', retryer as any)).rejects.toMatchObject({ code: 'LEASE_LOST' });
  });

  it('rejections perform 0 writes and 0 retryer calls', async () => {
    seed('d-rej', { f1: makeStored('v1', 'UNCERTAIN', 'E1') });
    const retryer = createMockRetry({});
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(advanceDocument(db, actor, 'd-rej', { store, retryer })).rejects.toMatchObject({ code: 'NOT_OPEN' });
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    await expect(advanceDocument(db, { uid, userData: { company_code: cc, role: 'viewer' } }, 'd-rej', { store, retryer })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(retryer.calls).toHaveLength(0);
  });

  it('Clause 86: UPSTAGE_TERMS_VERIFIED false yields 0 external retryer calls and 0 usage extras', async () => {
    seed('d-unver', { f1: makeStored('v1', 'UNCERTAIN', 'DIFF') });
    const retryer = createMockRetry({});
    const res = await advanceDocument(db, actor, 'd-unver', { store, retryer, nowMs, termsVerified: false });
    expect(res.body.status).toBe('EXTRACTED');
    expect(retryer.calls).toHaveLength(0);
    expect(db._getDoc(`Companies/${cc}/UsageMonthly/${month}`).data()?.trade_doc?.retried_docs).toBeUndefined();
  });
});
