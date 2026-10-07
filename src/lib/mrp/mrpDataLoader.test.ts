import { describe, expect, it, vi, beforeEach } from 'vitest';
import { loadMrpInput } from './mrpDataLoader';
import { listCompanyItems } from '../inventory/companyItems';

vi.mock('../inventory/companyItems', () => ({ listCompanyItems: vi.fn() }));

interface MockDbOptions {
  boms?: Array<Record<string, unknown> & { id: string }>;
  clients?: Record<string, Record<string, unknown>>;
  pos?: Array<{ id: string; status: string; items?: Array<Record<string, unknown>> }>;
}

function createStrictMockDb(opts: MockDbOptions) {
  const err = () => { throw new Error('STRICT_MOCK_WRITE_PROHIBITED'); };
  return {
    runTransaction: err, batch: err,
    collection: (c: string) => ({
      doc: () => ({
        collection: (sub: string) => {
          if (sub === 'BOM') {
            return {
              doc: (id: string) => ({
                get: async () => { const b = opts.boms?.find((x) => x.id === id); return { exists: !!b, data: () => b }; },
                set: err, update: err, delete: err,
              }),
              where: (f: string, op: string, v: string) => ({
                limit: (l: number) => ({
                  get: async () => {
                    const docs = (opts.boms || []).filter((b) => b[f] === v).slice(0, l).map((b) => ({ id: b.id, data: () => b }));
                    return { empty: docs.length === 0, docs };
                  },
                }),
              }),
            };
          }
          if (sub === 'PurchaseOrders') {
            return {
              limit: (lim: number) => ({
                get: async () => ({
                  docs: (opts.pos || []).slice(0, lim).map((p) => ({
                    id: p.id,
                    data: () => ({ status: p.status }),
                    ref: { collection: () => ({ get: async () => ({ docs: (p.items || []).map((it) => ({ data: () => it })) }) }) },
                  })),
                }),
              }),
            };
          }
          if (sub === 'Clients') {
            return {
              doc: (cid: string) => ({
                get: async () => { const cl = opts.clients?.[cid]; return { exists: !!cl, data: () => cl }; },
                set: err, update: err, delete: err,
              }),
            };
          }
          throw new Error(`Unexpected subcollection ${sub}`);
        },
      }),
    }),
  } as any;
}

describe('mrpDataLoader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCompanyItems).mockResolvedValue([]);
  });

  it('2단 BOM(반제품 product_code = 자재 sku_code) → 트리 2단', async () => {
    const db = createStrictMockDb({
      boms: [
        { id: 'ROOT', product_code: 'ROOT', product_name: '완제품A', materials: [{ name: '반제품B', sku_code: 'SUB_B', qty: 2 }] },
        { id: 'SUB', product_code: 'SUB_B', product_name: '반제품B', materials: [{ name: '자재C', sku_code: 'MAT_C', qty: 4 }] },
      ],
    });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children).toHaveLength(1);
    expect(res.root?.children?.[0].children).toHaveLength(1);
    expect(res.root?.children?.[0].children?.[0].itemId).toBe('MAT_C');
  });

  it('순환(A 의 자재 B, B 의 자재 A) → 중단·cycleProductCodes', async () => {
    const db = createStrictMockDb({
      boms: [
        { id: 'P_A', product_code: 'P_A', product_name: 'A', materials: [{ name: 'B', sku_code: 'P_B', qty: 1 }] },
        { id: 'P_B', product_code: 'P_B', product_name: 'B', materials: [{ name: 'A', sku_code: 'P_A', qty: 1 }] },
      ],
    });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'P_A' });
    expect(res.flags.cycleProductCodes).toContain('P_A');
  });

  it('깊이 7 → 6에서 멈춤', async () => {
    const boms = Array.from({ length: 7 }, (_, i) => ({
      id: `L${i + 1}`, product_code: `L${i + 1}`, product_name: `L${i + 1}`,
      materials: [{ name: `L${i + 2}`, sku_code: `L${i + 2}`, qty: 1 }],
    }));
    const res = await loadMrpInput(createStrictMockDb({ boms }), 'COMP1', { productKey: 'L1' });
    let curr = res.root, depth = 1;
    while (curr?.children?.[0]) { curr = curr.children[0]; depth += 1; }
    expect(depth).toBe(6);
  });

  it('같은 sku 가 창고 2곳 → 재고 합산, qc_hold 차감', async () => {
    vi.mocked(listCompanyItems).mockResolvedValue([
      { id: 'i1', listId: 'WH1', ref: {} as any, data: { sku_code: 'MAT1', quantity: 10, qc_hold_qty: 2 } },
      { id: 'i2', listId: 'WH2', ref: {} as any, data: { sku_code: 'MAT1', quantity: 20, qc_hold_qty: 5 } },
    ]);
    const db = createStrictMockDb({ boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '자재', sku_code: 'MAT1', qty: 1 }] }] });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children?.[0].currentStock).toBe(23); // (10-2) + (20-5)
  });

  it('매칭 안 되는 자재 → 0·unmatchedItems', async () => {
    const db = createStrictMockDb({ boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '미등록', sku_code: 'NF', qty: 1 }] }] });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children?.[0].currentStock).toBe(0);
    expect(res.flags.unmatchedItems).toContain('NF');
  });

  it('열린 PO 2건(하나 RECEIVED) → 열린 것만 inFlight', async () => {
    const db = createStrictMockDb({
      boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '자재', sku_code: 'MAT1', qty: 1 }] }],
      pos: [
        { id: 'PO1', status: 'PENDING', items: [{ sku_code: 'MAT1', quantity: 15 }] },
        { id: 'PO2', status: 'RECEIVED', items: [{ sku_code: 'MAT1', quantity: 25 }] },
      ],
    });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children?.[0].inFlightQty).toBe(15);
  });

  it('vendor_id 있는데 Clients 없음 → 비움·unresolved', async () => {
    vi.mocked(listCompanyItems).mockResolvedValue([
      { id: 'i1', listId: 'WH1', ref: {} as any, data: { sku_code: 'MAT1', preferred_vendor_id: 'V_GHOST' } },
    ]);
    const db = createStrictMockDb({ boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '자재', sku_code: 'MAT1', qty: 1 }] }] });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children?.[0].preferredVendorId).toBeUndefined();
    expect(res.flags.unresolvedVendorItems).toContain('MAT1');
  });

  it('Clients 있음 → 이름 설정 및 캐시', async () => {
    vi.mocked(listCompanyItems).mockResolvedValue([
      { id: 'i1', listId: 'WH1', ref: {} as any, data: { sku_code: 'MAT1', vendor_id: 'V1' } },
      { id: 'i2', listId: 'WH1', ref: {} as any, data: { sku_code: 'MAT2', vendor_id: 'V1' } },
    ]);
    const db = createStrictMockDb({
      boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '자재1', sku_code: 'MAT1', qty: 1 }, { name: '자재2', sku_code: 'MAT2', qty: 1 }] }],
      clients: { V1: { client_name: '성우정밀' } },
    });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children?.[0].preferredVendorName).toBe('성우정밀');
    expect(res.root?.children?.[1].preferredVendorName).toBe('성우정밀');
    expect(res.readCount).toBeLessThanOrEqual(10);
  });

  it('lead_time 없음 → 7·assumed', async () => {
    vi.mocked(listCompanyItems).mockResolvedValue([{ id: 'i1', listId: 'WH1', ref: {} as any, data: { sku_code: 'MAT1' } }]);
    const db = createStrictMockDb({ boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '자재', sku_code: 'MAT1', qty: 1 }] }] });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(res.root?.children?.[0].leadTimeDays).toBe(7);
    expect(res.root?.children?.[0].moq).toBe(1);
    expect(res.flags.leadTimeAssumedItems).toContain('MAT1');
  });

  it('다른 회사 데이터 미사용(listCompanyItems 에 cc 전달 단언)', async () => {
    const db = createStrictMockDb({ boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [] }] });
    await loadMrpInput(db, 'CORP_XYZ', { productKey: 'ROOT' });
    expect(listCompanyItems).toHaveBeenCalledWith(expect.anything(), 'CORP_XYZ');
  });

  it("'협력사' 문자열이 결과 어디에도 없음 및 쓰기 0", async () => {
    const db = createStrictMockDb({ boms: [{ id: 'ROOT', product_code: 'ROOT', materials: [{ name: '자재', sku_code: 'MAT1', qty: 1 }] }] });
    const res = await loadMrpInput(db, 'COMP1', { productKey: 'ROOT' });
    expect(JSON.stringify(res)).not.toContain('협력사');
  });
});
