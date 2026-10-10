import { describe, expect, it, vi, beforeEach } from 'vitest';
import { getTradeDocument, getTradeFileUrl, listTradeDocuments } from './tradeDocQuery';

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
    _set: (p: string, v: any) => store.set(p, v),
    collection: (col: string) => ({
      doc: (id: string) => ({
        get: async () => ({ exists: store.has(`${col}/${id}`), data: () => store.get(`${col}/${id}`) }),
        collection: (sub: string) => ({
          doc: (subId: string) => ({
            get: async () => ({ exists: store.has(`${col}/${id}/${sub}/${subId}`), data: () => store.get(`${col}/${id}/${sub}/${subId}`) }),
          }),
          where(f: string, o: string, v: any) { return this._q([{ f, o, v }]); },
          orderBy(f: string, d: string) { return this._q([], { f, d }); },
          _q(filters: any[] = [], order = { f: 'created_at', d: 'desc' }, after: any = null, lim = 50): any {
            return {
              where: (f: string, o: string, v: any) => this._q([...filters, { f, o, v }], order, after, lim),
              orderBy: (f: string, d: string) => this._q(filters, { f, d }, after, lim),
              startAfter: (val: any) => this._q(filters, order, val, lim),
              limit: (n: number) => this._q(filters, order, after, n),
              get: async () => {
                const prefix = `${col}/${id}/${sub}/`;
                let list: any[] = [];
                for (const [k, v] of store.entries()) {
                  if (k.startsWith(prefix)) list.push({ id: k.slice(prefix.length), data: () => v });
                }
                for (const flt of filters) list = list.filter((x) => x.data()[flt.f] === flt.v);
                list.sort((a, b) => b.data().created_at - a.data().created_at);
                if (after !== null) list = list.filter((x) => x.data().created_at < after);
                return { docs: list.slice(0, lim) };
              },
            };
          },
        }),
      }),
    }),
  };
}

describe('tradeDocQuery service', () => {
  let db: any;
  const cc = 'COMP01';
  const adminActor = { uid: 'u-admin', userData: { company_code: cc, role: 'admin', branch_uid: 'b1' } };
  const wvActor = { uid: 'u-wv', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
  const mockStore = { presignDownload: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockDb();
    db._set('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    db._set(`Companies/${cc}`, { company_code: cc, branch_isolation: false });
    mocks.checkWritePermission.mockImplementation(async (_u, _c, perm) => perm === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    mockStore.presignDownload.mockResolvedValue({ url: 'https://r2/v1/0.pdf', expiresInSec: 300 });
  });

  function seed(id: string, over: any = {}, comp = cc) {
    db._set(`Companies/${comp}/TradeDocuments/${id}`, {
      doc_type: 'BL', status: 'EXTRACTED', created_at: 1000, branch_uid: 'b1',
      files: [{ r2_key: `trade-docs/${comp}/${id}/v1/0.pdf`, mime: 'application/pdf', size_bytes: 10, pages: 1 }],
      fields: { bl_number: { value: 'BL-1' } }, lc_id: 'LCSECRET', lc_check: { lc_id: 'LCSECRET', counts: {} },
      request_hash: 'HASH_LEAK', charge_key: 'CHG_LEAK', ...over,
    });
  }

  it('목록: 최신순 정렬, 필터별 조회, 2개 필터 금지 및 잘못된 필터 400', async () => {
    seed('d1', { created_at: 100 }); seed('d2', { created_at: 300 }); seed('d3', { created_at: 200, status: 'CONFIRMED' });
    const res = await listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(res.body.docs.map((d: any) => d.id)).toEqual(['d2', 'd3', 'd1']);

    const filt = await listTradeDocuments(db, adminActor, { status: 'CONFIRMED', shipment_id: null, lc_id: null, cursor: null });
    expect(filt.body.docs.map((d: any) => d.id)).toEqual(['d3']);

    await expect(listTradeDocuments(db, adminActor, { status: 'CONFIRMED', shipment_id: 's1', lc_id: null, cursor: null })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    for (const bad of [{ status: 'DELETING' }, { status: 'BAD' }, { cursor: 'abc' }, { shipment_id: '../x' }]) {
      await expect(listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null, ...bad })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
  });

  it('목록: 커서 페이징(49건 null, 50건 있음, 51건 분할) 및 타사·지점 격리·DELETING 제외', async () => {
    for (let i = 1; i <= 49; i++) seed(`doc49-${i}`, { created_at: 1000 + i });
    const p49 = await listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(p49.body.docs.length).toBe(49);
    expect(p49.body.next_cursor).toBeNull();

    seed('doc-50', { created_at: 1050 });
    const p50 = await listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(p50.body.docs.length).toBe(50);
    expect(p50.body.next_cursor).toBe('1001');

    seed('doc-51', { created_at: 1051 });
    const p51a = await listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(p51a.body.docs.length).toBe(50);
    expect(p51a.body.next_cursor).toBe('1002');
    const p51b = await listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: p51a.body.next_cursor });
    expect(p51b.body.docs.length).toBe(1);
    expect(p51b.body.next_cursor).toBeNull();

    seed('other-co', { created_at: 9999 }, 'COMP02');
    seed('deleting-doc', { status: 'DELETING', created_at: 9998 });
    const pIso = await listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(pIso.body.docs.some((d: any) => d.id === 'other-co' || d.id === 'deleting-doc')).toBe(false);

    db._set(`Companies/${cc}`, { company_code: cc, branch_isolation: true });
    seed('b2-doc', { branch_uid: 'b2', created_at: 8000 });
    const bRes = await listTradeDocuments(db, wvActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(bRes.body.docs.some((d: any) => d.id === 'b2-doc')).toBe(false);
  });

  it('목록: 창고 전용(WV) 신용장 필드 제거 및 송장/AUTO 제외, 영업 조회 권한 및 오류 차단', async () => {
    seed('bl-1', { doc_type: 'BL' }); seed('inv-1', { doc_type: 'INVOICE' }); seed('auto-1', { doc_type: 'AUTO' });
    const wvRes = await listTradeDocuments(db, wvActor, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(wvRes.body.docs.map((d: any) => d.id)).toEqual(['bl-1']);
    const raw = JSON.stringify(wvRes);
    expect(raw).not.toContain('lc_id');
    expect(raw).not.toContain('LCSECRET');

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    const salesRes = await listTradeDocuments(db, { uid: 'u-sales', userData: { company_code: cc, role: 'staff' } }, { status: null, shipment_id: null, lc_id: null, cursor: null });
    expect(salesRes.body.docs.length).toBe(3);
    expect(JSON.stringify(salesRes)).toContain('lc_summary');

    await expect(listTradeDocuments(db, { uid: 'u-view', userData: { company_code: cc, role: 'viewer' } }, { status: null, shipment_id: null, lc_id: null, cursor: null })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    db._set('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(listTradeDocuments(db, adminActor, { status: null, shipment_id: null, lc_id: null, cursor: null })).rejects.toMatchObject({ code: 'NOT_OPEN' });
  });

  it('상세: 정상 조회, WV 는 INVOICE 404, BL 은 200(신용장 제거), 타사 404, 민감키 제외', async () => {
    seed('bl-doc', { doc_type: 'BL' }); seed('inv-doc', { doc_type: 'INVOICE' });
    const adm = await getTradeDocument(db, adminActor, 'bl-doc');
    expect(adm.status).toBe(200);
    expect(JSON.stringify(adm)).not.toContain('HASH_LEAK');

    await expect(getTradeDocument(db, wvActor, 'inv-doc')).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    const wvBl = await getTradeDocument(db, wvActor, 'bl-doc');
    expect(wvBl.status).toBe(200);
    expect(JSON.stringify(wvBl)).not.toContain('lc_id');
    expect(JSON.stringify(wvBl)).not.toContain('LCSECRET');

    await expect(getTradeDocument(db, { uid: 'u2', userData: { company_code: 'OTHER', role: 'admin' } }, 'bl-doc')).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
  });

  it('파일: n=0 정상 서명, n 이상치 404, UPLOADING 409, WV 송장 404, url 외 경로 미노출', async () => {
    seed('f-doc', { files: [{ r2_key: 'trade-docs/COMP01/f-doc/v1/0.pdf', mime: 'application/pdf' }] });
    const fRes = await getTradeFileUrl(db, adminActor, 'f-doc', '0', { store: mockStore as any });
    expect(fRes.status).toBe(200);
    expect(fRes.body.url).toBe('https://r2/v1/0.pdf');
    expect(mockStore.presignDownload).toHaveBeenCalledWith({ key: 'trade-docs/COMP01/f-doc/v1/0.pdf', mime: 'application/pdf' });

    for (const badN of ['-1', '1.5', '01', 'x', '99', '../']) {
      await expect(getTradeFileUrl(db, adminActor, 'f-doc', badN, { store: mockStore as any })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    }

    seed('up-doc', { files: [{ r2_key: null, mime: 'application/pdf' }] });
    await expect(getTradeFileUrl(db, adminActor, 'up-doc', '0', { store: mockStore as any })).rejects.toMatchObject({ code: 'INVALID_STATUS' });

    seed('inv-f', { doc_type: 'INVOICE', files: [{ r2_key: 'trade-docs/COMP01/inv-f/v1/0.pdf', mime: 'application/pdf' }] });
    await expect(getTradeFileUrl(db, wvActor, 'inv-f', '0', { store: mockStore as any })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    const wvBlFile = await getTradeFileUrl(db, wvActor, 'f-doc', '0', { store: mockStore as any });
    expect(wvBlFile.status).toBe(200);
  });
});
