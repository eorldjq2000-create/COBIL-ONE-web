import { describe, expect, it, vi, beforeEach } from 'vitest';
import { deleteTradeDocument, voidTradeDocument } from './tradeDocDelete';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

function createMockDb() {
  const store = new Map<string, any>();
  return {
    _store: store,
    _set: (p: string, v: any) => store.set(p, JSON.parse(JSON.stringify(v))),
    collection: (col: string) => ({
      doc: (id: string) => ({
        path: `${col}/${id}`,
        get: async () => ({ exists: store.has(`${col}/${id}`), data: () => store.get(`${col}/${id}`) }),
        collection: (sub: string) => ({
          doc: (subId: string) => {
            const path = `${col}/${id}/${sub}/${subId}`;
            return {
              path,
              get: async () => {
                const val = store.get(path);
                return { exists: store.has(path), data: () => (val ? JSON.parse(JSON.stringify(val)) : undefined) };
              },
            };
          },
        }),
      }),
    }),
    async runTransaction(cb: any) {
      const rawTx = {
        async get(ref: any) { return ref.get(); },
        update(ref: any, data: any) { store.set(ref.path, { ...(store.get(ref.path) || {}), ...data }); },
        set(ref: any, data: any, opts: any) {
          const cur = opts?.merge ? store.get(ref.path) || {} : {};
          store.set(ref.path, { ...cur, ...data });
        },
        delete(ref: any) { store.delete(ref.path); },
      };
      return cb(createStrictTx(rawTx));
    },
  };
}

function createMemStore(keys: string[] = []) {
  const set = new Set(keys);
  let failKey: string | null = null;
  return {
    _set: set,
    setFailKey: (k: string | null) => { failKey = k; },
    remove: vi.fn(async (k: string) => {
      if (failKey === k) throw new Error('R2_ERROR');
      set.delete(k);
    }),
  };
}

describe('tradeDocDelete service', () => {
  let db: any;
  const cc = 'COMP01';
  const masterActor = { uid: 'u-m', userData: { company_code: cc, role: 'master', branch_uid: 'b1' } };
  const adminActor = { uid: 'u-a', userData: { company_code: cc, role: 'admin', branch_uid: 'b1' } };
  const wvActor = { uid: 'u-w', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockDb();
    db._set('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    db._set(`Companies/${cc}`, { company_code: cc, branch_isolation: false });
    mocks.checkWritePermission.mockImplementation(async (_u, _c, perm) => perm === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
  });

  function seedDoc(id: string, over: any = {}, comp = cc) {
    db._set(`Companies/${comp}/TradeDocuments/${id}`, {
      doc_type: 'BL', status: 'EXTRACTED', branch_uid: 'b1', rev: 1,
      files: [{ upload_key: `up-${id}`, r2_key: `r2-${id}`, mime: 'application/pdf' }],
      ...over,
    });
  }

  it('삭제 정상(UPLOADED, EXTRACTED, FAILED) 및 UPLOADING(리스 만료) 처리', async () => {
    for (const status of ['UPLOADED', 'EXTRACTED', 'FAILED'] as const) {
      seedDoc('doc-x', { status });
      const store = createMemStore(['up-doc-x', 'r2-doc-x']);
      const res = await deleteTradeDocument(db, adminActor, 'doc-x', { store: store as any });
      expect(res.body).toEqual({ deleted: true, id: 'doc-x' });
      expect(db._store.has(`Companies/${cc}/TradeDocuments/doc-x`)).toBe(false);
      expect(store._set.size).toBe(0);
    }
    seedDoc('doc-up', { status: 'UPLOADING', lease_until: 500, files: [{ upload_key: 'up-1', r2_key: null }] });
    const upStore = createMemStore(['up-1']);
    const upRes = await deleteTradeDocument(db, adminActor, 'doc-up', { store: upStore as any, nowMs: 600 });
    expect(upRes.body.deleted).toBe(true);
  });

  it('상태별 삭제 차단: UPLOADING 리스 유효(409), EXTRACTING/RETRYING(409), CONFIRMED/VOID(409)', async () => {
    const store = createMemStore();
    seedDoc('d-lease', { status: 'UPLOADING', lease_until: 2000 });
    await expect(deleteTradeDocument(db, adminActor, 'd-lease', { store: store as any, nowMs: 1000 })).rejects.toMatchObject({ code: 'UPLOAD_IN_PROGRESS' });
    seedDoc('d-ext', { status: 'EXTRACTING' });
    await expect(deleteTradeDocument(db, adminActor, 'd-ext', { store: store as any })).rejects.toMatchObject({ code: 'EXTRACT_IN_PROGRESS' });
    seedDoc('d-ret', { status: 'RETRYING' });
    await expect(deleteTradeDocument(db, adminActor, 'd-ret', { store: store as any })).rejects.toMatchObject({ code: 'EXTRACT_IN_PROGRESS' });
    seedDoc('d-conf', { status: 'CONFIRMED' });
    await expect(deleteTradeDocument(db, adminActor, 'd-conf', { store: store as any })).rejects.toMatchObject({ code: 'INVALID_STATUS' });
    expect(store.remove).not.toHaveBeenCalled();
  });

  it('R2 삭제 부분 실패 시 DELETING 유지 및 재시도 성공, 동시 삭제 멱등성', async () => {
    seedDoc('d-fail', { files: [{ upload_key: 'k1', r2_key: 'k2' }] });
    const store = createMemStore(['k1', 'k2']);
    store.setFailKey('k2');
    await expect(deleteTradeDocument(db, adminActor, 'd-fail', { store: store as any })).rejects.toMatchObject({ code: 'STORE_ERROR' });
    expect(db._store.get(`Companies/${cc}/TradeDocuments/d-fail`).status).toBe('DELETING');
    expect(store._set.has('k1')).toBe(false);

    store.setFailKey(null);
    const retryRes = await deleteTradeDocument(db, adminActor, 'd-fail', { store: store as any });
    expect(retryRes.body.deleted).toBe(true);
    expect(db._store.has(`Companies/${cc}/TradeDocuments/d-fail`)).toBe(false);

    seedDoc('d-conc', { files: [{ upload_key: 'c1' }] });
    const cStore = createMemStore(['c1']);
    const [c1, c2] = await Promise.all([
      deleteTradeDocument(db, adminActor, 'd-conc', { store: cStore as any }),
      deleteTradeDocument(db, adminActor, 'd-conc', { store: cStore as any }),
    ]);
    expect(c1.body.deleted).toBe(true);
    expect(c2.body.deleted).toBe(true);
    expect(db._store.has(`Companies/${cc}/TradeDocuments/d-conc`)).toBe(false);
  });

  it('삭제 권한 검증: WV 가 INVOICE 404, 영업조회전용 403, 타사/타지점 404', async () => {
    const store = createMemStore();
    seedDoc('inv-1', { doc_type: 'INVOICE' });
    await expect(deleteTradeDocument(db, wvActor, 'inv-1', { store: store as any })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    const salesOnly = { uid: 'u-s', userData: { company_code: cc, role: 'staff' } };
    await expect(deleteTradeDocument(db, salesOnly, 'inv-1', { store: store as any })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    seedDoc('other-co', {}, 'OTHER');
    await expect(deleteTradeDocument(db, adminActor, 'other-co', { store: store as any })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
  });

  it('void: master/admin 정상(사유 trim, 출하 해제, R2보존), 타 서류 연결 출하 보호', async () => {
    db._set(`Companies/${cc}/Shipments/s-1`, { trade_docs: { bl_doc_id: 'bl-1', bl_number: 'B1' } });
    seedDoc('bl-1', { status: 'CONFIRMED', shipment_id: 's-1' });
    const res = await voidTradeDocument(db, masterActor, 'bl-1', { reason: '  사유 테스트  ' }, { nowMs: 5000 });
    expect(res.body).toEqual({ status: 'VOID', void_reason: '사유 테스트', voided_at: 5000 });
    expect(db._store.get(`Companies/${cc}/Shipments/s-1`).trade_docs).toBeNull();
    expect(db._store.get(`Companies/${cc}/TradeDocuments/bl-1`).status).toBe('VOID');

    db._set(`Companies/${cc}/Shipments/s-2`, { trade_docs: { bl_doc_id: 'other-bl' } });
    seedDoc('bl-2', { status: 'CONFIRMED', shipment_id: 's-2' });
    await voidTradeDocument(db, adminActor, 'bl-2', { reason: 'ok' }, { nowMs: 6000 });
    expect(db._store.get(`Companies/${cc}/Shipments/s-2`).trade_docs.bl_doc_id).toBe('other-bl');
  });

  it('void 오류 차단: 일반직원 403, reason 유효성 400, EXTRACTED/이미VOID 409', async () => {
    seedDoc('v-doc', { status: 'CONFIRMED' });
    await expect(voidTradeDocument(db, wvActor, 'v-doc', { reason: 'test' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    for (const bad of ['', '   ', 'x'.repeat(201), null, 123]) {
      await expect(voidTradeDocument(db, adminActor, 'v-doc', { reason: bad })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
    seedDoc('unconf', { status: 'EXTRACTED' });
    await expect(voidTradeDocument(db, adminActor, 'unconf', { reason: 'test' })).rejects.toMatchObject({ code: 'INVALID_STATUS' });
    seedDoc('already-void', { status: 'VOID' });
    await expect(voidTradeDocument(db, adminActor, 'already-void', { reason: 'test' })).rejects.toMatchObject({ code: 'INVALID_STATUS' });
  });
});
