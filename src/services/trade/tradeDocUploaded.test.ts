import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createMemoryTradeStore } from '@/lib/trade/adapters/testing/mockAdapters';
import { confirmUploaded } from './tradeDocUploaded';
import {
  create1PagePdf, create100PagePdf, create101PageObjStmPdf, createOwnerEncryptedPdf,
  createEscapedOpenActionPdf, createObjStmJsPdf, createIncrementalAttachmentPdf,
  createTruncatedPdf, createDisguisedPngPdf, createPngDimensions, create1x1Png,
} from '@/lib/trade/testing/pdfFixtures';

const mocks = vi.hoisted(() => ({ checkWritePermission: vi.fn(), checkViewPermission: vi.fn() }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('tradeDocUploaded service', () => {
  let db: any;
  let store: any;
  const cc = 'COMP_UPLOAD_TEST';
  const actor = { uid: 'u-1', userData: { company_code: cc, role: 'admin', branch_uid: 'br-1' } };
  const hashOf = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

  function seedDoc(docId: string, files: any[], overrides: Record<string, any> = {}) {
    db._setDoc(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'UPLOADING', lease_until: null, rev: 1, branch_uid: 'br-1', files, ...overrides,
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
    db._setDoc('SystemConfig/UsagePricing', {
      trade_doc: { charging_enabled: true, coins_per_doc: 10, page_limit: 20, extra_page_coins: 1, free_trial_docs: 5 },
    });
    db._setDoc(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 1 });
  });

  it('normal 1-page PDF confirms UPLOADED, promotes to finalKey, removes upload key', async () => {
    const bytes = create1PagePdf();
    const sha = hashOf(bytes);
    const upKey = `trade-docs/${cc}/doc-1/up/0`;
    store.putForTest(upKey, bytes, 'application/pdf');
    seedDoc('doc-1', [{ upload_key: upKey, r2_key: null, mime: 'application/pdf', size_bytes: bytes.length, pages: null, sha256: sha }]);

    const res = await confirmUploaded(db, actor, 'doc-1', { store });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('UPLOADED');
    expect(res.body.page_count).toBe(1);
    expect(res.body.estimated_coins).toBe(0);
    expect(res.body.free_trial_left).toBe(4);
    expect(store.keys()).toContain(`trade-docs/${cc}/doc-1/v1/0.pdf`);
    expect(store.keys()).not.toContain(upKey);

    const docSnap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc('doc-1').get();
    expect(docSnap.data().status).toBe('UPLOADED');
    expect(docSnap.data().page_count).toBe(1);
  });

  it('multiple images verify and count pages correctly', async () => {
    const png = create1x1Png();
    const sha = hashOf(png);
    const files = [0, 1, 2].map((i) => {
      const key = `trade-docs/${cc}/doc-img/up/${i}`;
      store.putForTest(key, png, 'image/png');
      return { upload_key: key, r2_key: null, mime: 'image/png', size_bytes: png.length, pages: null, sha256: sha };
    });
    seedDoc('doc-img', files);
    const res = await confirmUploaded(db, actor, 'doc-img', { store });
    expect(res.body.page_count).toBe(3);
  });

  it('100-page OK, 101-page fails with TOO_MANY_PAGES', async () => {
    const p100 = create100PagePdf();
    store.putForTest(`trade-docs/${cc}/d100/up/0`, p100, 'application/pdf');
    seedDoc('d100', [{ upload_key: `trade-docs/${cc}/d100/up/0`, r2_key: null, mime: 'application/pdf', size_bytes: p100.length, pages: null, sha256: hashOf(p100) }]);
    expect((await confirmUploaded(db, actor, 'd100', { store })).body.page_count).toBe(100);

    const p101 = create101PageObjStmPdf();
    store.putForTest(`trade-docs/${cc}/d101/up/0`, p101, 'application/pdf');
    seedDoc('d101', [{ upload_key: `trade-docs/${cc}/d101/up/0`, r2_key: null, mime: 'application/pdf', size_bytes: p101.length, pages: null, sha256: hashOf(p101) }]);
    await expect(confirmUploaded(db, actor, 'd101', { store })).rejects.toThrow(expect.objectContaining({ code: 'TOO_MANY_PAGES' }));
    const d101Snap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc('d101').get();
    expect(d101Snap.data().status).toBe('FAILED');
    expect(d101Snap.data().error.code).toBe('TOO_MANY_PAGES');
  });

  it.each([
    ['PDF_ENCRYPTED', createOwnerEncryptedPdf, 'application/pdf'],
    ['PDF_UNSAFE', createEscapedOpenActionPdf, 'application/pdf'],
    ['PDF_UNSAFE', createObjStmJsPdf, 'application/pdf'],
    ['PDF_UNSAFE', createIncrementalAttachmentPdf, 'application/pdf'],
    ['PDF_CORRUPT', createTruncatedPdf, 'application/pdf'],
    ['TYPE_MISMATCH', createDisguisedPngPdf, 'application/pdf'],
    ['IMAGE_TOO_LARGE', () => createPngDimensions(8000, 8000), 'image/png'],
  ])('safety rejection %s sets status FAILED and cleans up R2', async (expectedCode, fixtureFn, mime) => {
    const b = fixtureFn();
    const id = `bad-${expectedCode}`;
    const upKey = `trade-docs/${cc}/${id}/up/0`;
    store.putForTest(upKey, b, mime);
    seedDoc(id, [{ upload_key: upKey, r2_key: null, mime, size_bytes: b.length, pages: null, sha256: hashOf(b) }]);

    await expect(confirmUploaded(db, actor, id, { store })).rejects.toThrow(expect.objectContaining({ code: expectedCode }));
    const snap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc(id).get();
    expect(snap.data().status).toBe('FAILED');
    expect(snap.data().error.code).toBe(expectedCode);
    expect(store.keys().filter((k: string) => k.includes(id))).toHaveLength(0);
  });

  it('size mismatch, missing upload, and hash mismatch handling', async () => {
    seedDoc('doc-miss', [{ upload_key: `trade-docs/${cc}/doc-miss/up/0`, r2_key: null, mime: 'application/pdf', size_bytes: 10, pages: null, sha256: 'a'.repeat(64) }]);
    await expect(confirmUploaded(db, actor, 'doc-miss', { store })).rejects.toThrow(expect.objectContaining({ code: 'UPLOAD_MISSING' }));
    const missSnap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc('doc-miss').get();
    expect(missSnap.data().status).toBe('UPLOADING');
    expect(missSnap.data().lease_until).toBeNull();

    const b1 = create1PagePdf();
    store.putForTest(`trade-docs/${cc}/doc-sz/up/0`, b1, 'application/pdf');
    seedDoc('doc-sz', [{ upload_key: `trade-docs/${cc}/doc-sz/up/0`, r2_key: null, mime: 'application/pdf', size_bytes: b1.length + 10, pages: null, sha256: hashOf(b1) }]);
    await expect(confirmUploaded(db, actor, 'doc-sz', { store })).rejects.toThrow(expect.objectContaining({ code: 'SIZE_MISMATCH' }));

    store.putForTest(`trade-docs/${cc}/doc-hash/up/0`, b1, 'application/pdf');
    seedDoc('doc-hash', [{ upload_key: `trade-docs/${cc}/doc-hash/up/0`, r2_key: null, mime: 'application/pdf', size_bytes: b1.length, pages: null, sha256: 'f'.repeat(64) }]);
    await expect(confirmUploaded(db, actor, 'doc-hash', { store })).rejects.toThrow(expect.objectContaining({ code: 'HASH_MISMATCH' }));
  });

  it('concurrency, replay of UPLOADED, and lease loss detection', async () => {
    const b = create1PagePdf();
    const upKey = `trade-docs/${cc}/doc-conc/up/0`;
    store.putForTest(upKey, b, 'application/pdf');
    seedDoc('doc-conc', [{ upload_key: upKey, r2_key: null, mime: 'application/pdf', size_bytes: b.length, pages: null, sha256: hashOf(b) }]);

    const p1 = confirmUploaded(db, actor, 'doc-conc', { store });
    const p2 = confirmUploaded(db, actor, 'doc-conc', { store });
    const results = await Promise.allSettled([p1, p2]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const replayRes = await confirmUploaded(db, actor, 'doc-conc', { store });
    expect(replayRes.status).toBe(200);

    store.putForTest(`trade-docs/${cc}/doc-lost/up/0`, b, 'application/pdf');
    seedDoc('doc-lost', [{ upload_key: `trade-docs/${cc}/doc-lost/up/0`, r2_key: null, mime: 'application/pdf', size_bytes: b.length, pages: null, sha256: hashOf(b) }]);
    const originalPromote = store.promote.bind(store);
    store.promote = async (param: any) => {
      await originalPromote(param);
      db._setDoc(`Companies/${cc}/TradeDocuments/doc-lost`, { lease_until: 99999999 }, { merge: true });
    };
    await expect(confirmUploaded(db, actor, 'doc-lost', { store })).rejects.toThrow(expect.objectContaining({ code: 'LEASE_LOST' }));
  });

  it('access control and branch isolation', async () => {
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: true });
    seedDoc('doc-iso', [], { branch_uid: 'br-other' });
    const branchActor = { uid: 'u-br', userData: { company_code: cc, role: 'staff', branch_uid: 'br-1' } };
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(confirmUploaded(db, branchActor, 'doc-iso', { store })).rejects.toThrow(expect.objectContaining({ code: 'DOC_NOT_FOUND' }));

    seedDoc('doc-inv', [], { doc_type: 'INVOICE', branch_uid: 'br-1' });
    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    await expect(confirmUploaded(db, branchActor, 'doc-inv', { store })).rejects.toThrow(expect.objectContaining({ code: 'DOC_NOT_FOUND' }));
  });
});
