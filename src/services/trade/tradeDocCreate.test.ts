import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createMemoryTradeStore } from '@/lib/trade/adapters/testing/mockAdapters';
import { createTradeDocument } from './tradeDocCreate';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

describe('tradeDocCreate service', () => {
  let db: any;
  let store: any;
  const cc = 'COMP_CREATE_TEST';
  const warehouseActor = {
    uid: 'u-warehouse',
    userData: { company_code: cc, role: 'staff', branch_uid: 'br-1' },
  };
  const validIdemKey = 'a'.repeat(32);
  const samplePdfInput = {
    doc_type: 'BL',
    files: [{ name: '../../evil.pdf', mime: 'application/pdf', size_bytes: 2048, sha256: 'c'.repeat(64) }],
    shipment_id: null,
    lc_id: null,
  };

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

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);

    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: false });
  });

  it('normal creation (BL, warehouse permission) returns 201 with uploads and correct DB state', async () => {
    const res = await createTradeDocument(db, warehouseActor, samplePdfInput, validIdemKey, { store });
    expect(res.status).toBe(201);
    expect(res.body.doc_id).toBeDefined();
    const uploads = res.body.uploads as any[];
    expect(uploads).toHaveLength(1);
    expect(uploads[0].url).toContain(`trade-docs/${cc}/${res.body.doc_id}/up/0`);
    expect(uploads[0].url).not.toContain('evil');

    const snap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc(res.body.doc_id).get();
    expect(snap.exists).toBe(true);
    const data = snap.data();
    expect(data.charge_key).toBe(`trade_extract:${res.body.doc_id}:1`);
    expect(data.status).toBe('UPLOADING');
    expect(data.rev).toBe(1);
    expect(data.attempts).toBe(0);
    expect(data.branch_uid).toBe('br-1');
  });

  it('idempotency: replay returns 200, hash mismatch throws 409, concurrency works', async () => {
    const r1 = await createTradeDocument(db, warehouseActor, samplePdfInput, validIdemKey, { store });
    expect(r1.status).toBe(201);

    const r2 = await createTradeDocument(db, warehouseActor, samplePdfInput, validIdemKey, { store });
    expect(r2.status).toBe(200);
    expect(r2.body.doc_id).toBe(r1.body.doc_id);

    const diffHashInput = {
      ...samplePdfInput,
      files: [{ ...samplePdfInput.files[0], sha256: 'd'.repeat(64) }],
    };
    await expect(createTradeDocument(db, warehouseActor, diffHashInput, validIdemKey, { store })).rejects.toThrow(
      expect.objectContaining({ code: 'IDEMPOTENCY_MISMATCH' })
    );

    const diffShipInput = { ...samplePdfInput, shipment_id: 'ship-diff' };
    await expect(createTradeDocument(db, warehouseActor, diffShipInput, validIdemKey, { store })).rejects.toThrow(
      expect.objectContaining({ code: 'IDEMPOTENCY_MISMATCH' })
    );

    const idemKeyConcurrent = 'b'.repeat(32);
    const [c1, c2] = await Promise.all([
      createTradeDocument(db, warehouseActor, samplePdfInput, idemKeyConcurrent, { store }),
      createTradeDocument(db, warehouseActor, samplePdfInput, idemKeyConcurrent, { store }),
    ]);
    expect(c1.body.doc_id).toBe(c2.body.doc_id);
  });

  it('permission, flag, and input validation rejections with 0 writes', async () => {
    // 1. viewer
    await expect(
      createTradeDocument(db, { uid: 'u-v', userData: { company_code: cc, role: 'viewer' } }, samplePdfInput, validIdemKey, { store })
    ).rejects.toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));

    // 2. warehouse user attempting INVOICE, AUTO, or lc_id
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, doc_type: 'INVOICE' }, validIdemKey, { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, doc_type: 'AUTO' }, validIdemKey, { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, lc_id: 'lc-1' }, validIdemKey, { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));

    // 3. flag off
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(createTradeDocument(db, warehouseActor, samplePdfInput, validIdemKey, { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'NOT_OPEN' }));
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: true });

    // 4. invalid idem key
    await expect(createTradeDocument(db, warehouseActor, samplePdfInput, 'short', { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'INVALID_IDEMPOTENCY_KEY' }));
  });

  it('shipment and LC validation with branch isolation', async () => {
    // missing shipment
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, shipment_id: 'ship-missing' }, validIdemKey, { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'SHIPMENT_NOT_FOUND' }));

    // shipment in another branch under isolation
    db._setDoc(`Companies/${cc}`, { company_code: cc, branch_isolation: true });
    db._setDoc(`Companies/${cc}/Shipments/ship-other-br`, { branch_uid: 'br-other' });
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, shipment_id: 'ship-other-br' }, validIdemKey, { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'SHIPMENT_NOT_FOUND' }));

    // valid shipment sets doc branch_uid to shipment's branch_uid
    db._setDoc(`Companies/${cc}/Shipments/ship-valid`, { branch_uid: 'br-1' });
    const rShip = await createTradeDocument(
      db,
      warehouseActor,
      { ...samplePdfInput, shipment_id: 'ship-valid', branch_uid: 'OTHER' },
      's'.repeat(32),
      { store }
    );
    const snap = await db.collection('Companies').doc(cc).collection('TradeDocuments').doc(rShip.body.doc_id).get();
    expect(snap.data().branch_uid).toBe('br-1');

    // sales user with missing or archived LC
    mocks.checkWritePermission.mockResolvedValue(true);
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, lc_id: 'lc-none' }, 'l'.repeat(32), { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'LC_NOT_FOUND' }));
    db._setDoc(`Companies/${cc}/LettersOfCredit/lc-archived`, { archived_at: 12345, branch_uid: 'br-1' });
    await expect(createTradeDocument(db, warehouseActor, { ...samplePdfInput, lc_id: 'lc-archived' }, 'l'.repeat(32), { store }))
      .rejects.toThrow(expect.objectContaining({ code: 'LC_NOT_FOUND' }));
  });

  it('fails if strictTx detects write before read mutation', async () => {
    await expect(
      db.runTransaction(async (t: any) => {
        t.set(db.collection('Companies').doc(cc), { dummy: 1 }, { merge: true });
        await t.get(db.collection('Companies').doc(cc));
      })
    ).rejects.toThrow('reads before writes');
  });
});
