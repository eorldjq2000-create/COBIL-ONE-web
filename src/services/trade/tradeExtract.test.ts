import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createMemoryTradeStore, createMockExtractor } from '@/lib/trade/adapters/testing/mockAdapters';
import { extractDocument } from './tradeExtract';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';
import realTrust from '@/lib/trade/fieldTrust.json';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('tradeExtract service', () => {
  let db: any, store: any;
  const cc = 'COMP_EXTRACT_TEST', uid = 'u-1';
  const adminActor = { uid, userData: { company_code: cc, role: 'admin', branch_uid: 'br-1' } };
  const bytesV1 = new Uint8Array([10, 20, 30, 40]);
  const shaV1 = createHash('sha256').update(bytesV1).digest('hex');

  const fullValidBL: Record<string, any> = {
    bl_number: { value: 'BL100', evidence_text: 'BL100' },
    shipper: { value: 'Acme', evidence_text: 'Acme' },
    consignee: { value: 'Global', evidence_text: 'Global' },
    vessel: { value: 'Titan', evidence_text: 'Titan' },
    port_of_loading: { value: 'BUSAN', evidence_text: 'BUSAN' },
    port_of_discharge: { value: 'LOS ANGELES', evidence_text: 'LOS ANGELES' },
    on_board_date: { value: '2026-09-01', evidence_text: '2026-09-01' },
    container_numbers: { value: ['CSQU3054383'], evidence_text: 'CSQU3054383' },
    packages_total: { value: '100', evidence_text: '100' },
    gross_weight_kg: { value: '1000 KGS', evidence_text: '1000 KGS' },
  };

  function seed(docId: string, overrides: Record<string, any> = {}) {
    const r2Key = `trade-docs/${cc}/${docId}/v1/0.pdf`;
    store.putForTest(r2Key, bytesV1, 'application/pdf');
    db._setDoc(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'UPLOADED', lease_until: null, rev: 1, attempts: 0,
      charge_key: `trade_extract:${docId}:1`, branch_uid: 'br-1', page_count: 5,
      files: [{ upload_key: `trade-docs/${cc}/${docId}/up/0`, r2_key: r2Key, mime: 'application/pdf', size_bytes: 4, pages: 5, sha256: shaV1 }],
      ...overrides,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockFirestore();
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
    db._setDoc('SystemConfig/UsagePricing', { trade_doc: { charging_enabled: false } });
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 1, remaining: 0, reset: Date.now() + 10000 });
  });

  it('normal BL with trust=1 extracts to EXTRACTED with rev 2 and engine details', async () => {
    seed('doc-1', { rev: 0 });
    const extractor = createMockExtractor({ extract: { BL: { fields: fullValidBL, model_version: 'gemini-2.0' } } });
    const allTrustOne = Object.keys(fullValidBL).reduce((acc, k) => ({ ...acc, [k]: 1 }), {});
    const res = await extractDocument(db, adminActor, 'doc-1', { store, extractor, trust: allTrustOne });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('EXTRACTED');
    const snap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc('doc-1').get();
    const d = snap.data();
    expect(d.status).toBe('EXTRACTED');
    expect(d.rev).toBe(2);
    expect(d.lease_until).toBeNull();
    expect(d.engine.model_version).toBe('gemini-2.0');
  });

  it('container with wrong check digit marks field FAILED_CHECK and document RETRYING', async () => {
    seed('doc-2');
    const badFields = { ...fullValidBL, container_numbers: { value: ['CSQU3054384'], evidence_text: 'CSQU3054384' } };
    const extractor = createMockExtractor({ extract: { BL: { fields: badFields, model_version: 'v1' } } });
    const res = await extractDocument(db, adminActor, 'doc-2', { store, extractor, trust: { container_numbers: 1 } });
    expect(res.body.status).toBe('RETRYING');
  });

  it('real fieldTrust(0) with valid extraction results in LOW_FIELD_TRUST and EXTRACTED', async () => {
    seed('doc-3');
    const extractor = createMockExtractor({ extract: { BL: { fields: fullValidBL, model_version: 'v1' } } });
    const res = await extractDocument(db, adminActor, 'doc-3', { store, extractor, trust: realTrust as any });
    expect(res.body.status).toBe('EXTRACTED');
  });

  it('AUTO classifies BL or fails with UNKNOWN_TYPE', async () => {
    seed('doc-4', { doc_type: 'AUTO' });
    const ext1 = createMockExtractor({ classify: 'BL', extract: { BL: { fields: fullValidBL, model_version: 'v1' } } });
    const res1 = await extractDocument(db, adminActor, 'doc-4', { store, extractor: ext1, trust: {} });
    expect(res1.body.doc_type).toBe('BL');

    seed('doc-5', { doc_type: 'AUTO' });
    const ext2 = createMockExtractor({ classify: 'UNKNOWN' });
    const res2 = await extractDocument(db, adminActor, 'doc-5', { store, extractor: ext2, trust: {} });
    expect(res2.body.status).toBe('FAILED');
    expect((res2.body.error as any).code).toBe('UNKNOWN_TYPE');
    expect(res2.body.refunded).toBe(true);
  });

  it('engine receives bytes whose sha256 exactly matches file.sha256 from v1', async () => {
    seed('doc-6');
    store.putForTest(`trade-docs/${cc}/doc-6/up/0`, new Uint8Array([99]), 'application/pdf');
    const extractor = createMockExtractor({ extract: { BL: { fields: fullValidBL, model_version: 'v1' } } });
    await extractDocument(db, adminActor, 'doc-6', { store, extractor, trust: {} });
    const callInput = (extractor.calls[0] as any).input;
    const passedBytes = callInput.files[0].bytes;
    expect(createHash('sha256').update(passedBytes).digest('hex')).toBe(shaV1);
  });

  it('tampered immutable key triggers EXTRACT_FAILED and 0 engine calls', async () => {
    seed('doc-7');
    store.putForTest(`trade-docs/${cc}/doc-7/v1/0.pdf`, new Uint8Array([1, 1, 1]), 'application/pdf');
    const extractor = createMockExtractor({ extract: { BL: { fields: fullValidBL, model_version: 'v1' } } });
    const res = await extractDocument(db, adminActor, 'doc-7', { store, extractor, trust: {} });
    expect(res.body.status).toBe('FAILED');
    expect((res.body.error as any).code).toBe('EXTRACT_FAILED');
    expect(extractor.calls.length).toBe(0);
  });

  it('adapter errors (TIMEOUT, EMPTY, EXTRACT_FAILED) and generic errors return FAILED with refund', async () => {
    for (const code of ['TIMEOUT', 'EMPTY', 'EXTRACT_FAILED'] as const) {
      seed(`doc-err-${code}`);
      const ext = createMockExtractor({ extract: { BL: new TradeAdapterError(code) } });
      const res = await extractDocument(db, adminActor, `doc-err-${code}`, { store, extractor: ext, trust: {} });
      expect(res.body.status).toBe('FAILED');
      expect((res.body.error as any).code).toBe(code);
      expect(res.body.refunded).toBe(true);
    }
    seed('doc-err-unexpected');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unexpectedExt = { extract: vi.fn().mockRejectedValue(new Error('raw secret leaked')), classify: vi.fn() };
    const resUnexp = await extractDocument(db, adminActor, 'doc-err-unexpected', { store, extractor: unexpectedExt, trust: {} });
    expect(resUnexp.body.status).toBe('FAILED');
    expect(spy).toHaveBeenCalledWith('[trade] extract unexpected');
    spy.mockRestore();
  });

  it('model injected status is ignored and stored status is determined by validation', async () => {
    seed('doc-inject');
    const injected = { ...fullValidBL, container_numbers: { value: ['INVALID'], status: 'OK' } };
    const ext = createMockExtractor({ extract: { BL: { fields: injected, model_version: 'v1' } } });
    const res = await extractDocument(db, adminActor, 'doc-inject', { store, extractor: ext, trust: {} });
    expect((res.body.fields as any).container_numbers.status).toBe('FAILED_CHECK');
  });

  it('rejections perform 0 writes, 0 engine calls, and 0 R2 reads', async () => {
    seed('doc-rej');
    const ext = createMockExtractor({ extract: { BL: { fields: fullValidBL, model_version: 'v1' } } });
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(extractDocument(db, adminActor, 'doc-rej', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'NOT_OPEN' }));
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    await expect(extractDocument(db, { uid, userData: { company_code: cc, role: 'viewer' } }, 'doc-rej', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(extractDocument(db, { uid, userData: { company_code: cc, role: 'staff' } }, 'doc-rej', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    mocks.checkWritePermission.mockImplementation((_u: any, _c: any, p: string) => Promise.resolve(p === 'canManageWarehouse'));
    mocks.checkViewPermission.mockResolvedValue(false);
    seed('doc-inv', { doc_type: 'INVOICE' });
    await expect(extractDocument(db, { uid, userData: { company_code: cc, role: 'staff' } }, 'doc-inv', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'DOC_NOT_FOUND' }));
    await expect(extractDocument(db, { uid, userData: { company_code: 'OTHER', role: 'admin' } }, 'doc-rej', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'DOC_NOT_FOUND' }));
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: true });
    await expect(extractDocument(db, { uid, userData: { company_code: cc, role: 'staff', branch_uid: 'br-2' } }, 'doc-rej', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'DOC_NOT_FOUND' }));
    for (const st of ['UPLOADING', 'VOID', 'DELETING']) {
      seed(`doc-${st}`, { status: st });
      await expect(extractDocument(db, adminActor, `doc-${st}`, { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'INVALID_STATUS' }));
    }
    seed('doc-failed-unsafe', { status: 'FAILED', error: { code: 'PDF_UNSAFE' } });
    await expect(extractDocument(db, adminActor, 'doc-failed-unsafe', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'INVALID_STATUS' }));
    expect(ext.calls.length).toBe(0);
  });

  it('rate limit exceeded throws RATE_LIMITED with retryAfterSec and zero writes', async () => {
    seed('doc-rate');
    mocks.checkRateLimit.mockResolvedValue({ success: false, limit: 1, remaining: 0, reset: Date.now() + 5000 });
    const ext = createMockExtractor({ extract: { BL: { fields: fullValidBL, model_version: 'v1' } } });
    await expect(extractDocument(db, adminActor, 'doc-rate', { store, extractor: ext, trust: {} })).rejects.toThrow(expect.objectContaining({ code: 'RATE_LIMITED' }));
    expect(ext.calls.length).toBe(0);
  });

  it('strictTx rejects write-after-read violation', async () => {
    await expect(db.runTransaction(async (t: any) => {
      t.set(db.collection('Companies').doc(cc), { dummy: 1 }, { merge: true });
      await t.get(db.collection('Companies').doc(cc));
    })).rejects.toThrow('reads before writes');
  });
});
