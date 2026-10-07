import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const writtenSets: any[] = [], writtenUpdates: any[] = [];

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/logistics/shipments/instruct', () => {
  const salesOrderRef = { id: 'SO-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const shipmentRef = { id: 'INS_IDEM_KEY_1' };
  const whItemsCol = { doc: vi.fn((id?: string) => ({ id: id || 'ITEM-1', _col: 'Lists' })), where: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  const invListItemsCol = { doc: vi.fn((id?: string) => ({ id: id || 'ITEM-1', _col: 'Inventory_Lists' })), where: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };

  const createReq = (body: any, key: string | null = 'IDEM_KEY_1') => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (key) headers['Idempotency-Key'] = key;
    return new NextRequest('http://localhost:3000/api/logistics/shipments/instruct', { method: 'POST', headers, body: JSON.stringify(body) });
  };

  const defaultSo = {
    status: 'APPROVED', branch_id: 'HQ', sales_order_no: 'SO-202610-001',
    items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 2, remaining_qty: 8 }],
  };

  const setupTxReads = (opts: { soData?: any; soExists?: boolean; idemDoc?: any; whQty?: number; listsQty?: number; invListQty?: number }) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore read after write violation');
      if (ref === shipmentRef || ref?.id === 'INS_IDEM_KEY_1') return opts.idemDoc ? { exists: true, data: () => opts.idemDoc } : { exists: false, data: () => null };
      if (ref === salesOrderRef || ref?.id === 'SO-1') return { exists: opts.soExists !== false && !!opts.soData, data: () => opts.soData };
      if (ref?.empty !== undefined) return ref;
      if (ref?._col === 'Inventory_Lists') {
        return { exists: opts.invListQty !== undefined, data: () => ({ quantity: opts.invListQty ?? 0 }) };
      }
      const q = opts.listsQty ?? opts.whQty;
      return { exists: q !== undefined, data: () => ({ quantity: q ?? 20 }) };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenSets.length = 0; writtenUpdates.length = 0;
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-wh-1', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '과장' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.transaction.set.mockImplementation((ref: any, data: any) => { hasWritten = true; writtenSets.push({ ref, data }); });
    mocks.transaction.update.mockImplementation((ref: any, data: any) => { hasWritten = true; writtenUpdates.push({ ref, data }); });
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          if (sub === 'Inventory_Lists') {
            return { doc: vi.fn((whId?: string) => ({ get: vi.fn(async () => ({ exists: whId === 'WH-1', data: () => ({ is_deleted: false }) })), collection: vi.fn(() => invListItemsCol) })) };
          }
          if (sub === 'Lists') {
            return { doc: vi.fn(() => ({ collection: vi.fn(() => whItemsCol) })) };
          }
          return { doc: vi.fn() };
        }),
      })),
    }));
  });

  it('정상 출하 지시 시 Shipments 1건만 기록하고 재고/원장/수주 등 그 외 쓰기는 0이다', async () => {
    setupTxReads({ soData: defaultSo, whQty: 50 });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe('READY');
    expect(writtenSets.length).toBe(1);
    expect(writtenUpdates.length).toBe(0);
    expect(writtenSets[0].data.lines).toEqual([{ item_key: 'ITEM-1', qty: 3 }]);
    expect(writtenSets[0].data.status).toBe('READY');
    expect(writtenSets[0].data.sales_order_id).toBe('SO-1');
  });

  it('수주 잔여 수량을 초과하면 400 에러 및 쓰기 0회', async () => {
    setupTxReads({ soData: defaultSo, whQty: 50 });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 9 }] }));
    expect(res.status).toBe(400);
    expect(writtenSets.length).toBe(0);
  });

  it('수량이 0, 음수, 소수면 400 에러 및 쓰기 0회', async () => {
    for (const qty of [0, -2, 1.5]) {
      const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty }] }));
      expect(res.status).toBe(400);
    }
    expect(writtenSets.length).toBe(0);
  });

  it('중복 품목 요청 시 400 에러 및 쓰기 0회', async () => {
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 1 }, { item_key: 'ITEM-1', qty: 2 }] }));
    expect(res.status).toBe(400);
    expect(writtenSets.length).toBe(0);
  });

  it('존재하지 않거나 삭제된 창고면 400 에러 및 쓰기 0회', async () => {
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-NONE', lines: [{ item_key: 'ITEM-1', qty: 1 }] }));
    expect(res.status).toBe(400);
    expect(writtenSets.length).toBe(0);
  });

  it('취소/거부된 수주면 409 에러 및 쓰기 0회', async () => {
    setupTxReads({ soData: { ...defaultSo, status: 'CANCELED' } });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 1 }] }));
    expect(res.status).toBe(409);
    expect(writtenSets.length).toBe(0);
  });

  it('PENDING 미승인 수주면 409 ORDER_NOT_APPROVED 에러 및 쓰기 0회', async () => {
    setupTxReads({ soData: { ...defaultSo, status: 'PENDING' } });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 1 }] }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('ORDER_NOT_APPROVED');
    expect(writtenSets.length).toBe(0);
  });

  it('타 지점 수주에 권한 없는 사용자는 403 에러 및 쓰기 0회', async () => {
    setupTxReads({ soData: { ...defaultSo, branch_id: 'BRANCH-BUSAN' } });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 1 }] }));
    expect(res.status).toBe(403);
    expect(writtenSets.length).toBe(0);
  });

  it('다른 회사 수주(존재하지 않는 수주)면 404 에러 및 쓰기 0회', async () => {
    setupTxReads({ soExists: false });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 1 }] }));
    expect(res.status).toBe(404);
    expect(writtenSets.length).toBe(0);
  });

  it('동일 멱등키 및 본문 재호출 시 기존 결과 반환 및 쓰기 0회', async () => {
    const { computeShipmentRequestHash } = await import('@/lib/logistics/shipmentIdempotency');
    const reqHash = computeShipmentRequestHash({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] });
    setupTxReads({ idemDoc: { request_hash: reqHash, shipment_no: 'SH-001' } });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] }));
    expect(res.status).toBe(200);
    expect((await res.json()).idempotent).toBe(true);
    expect(writtenSets.length).toBe(0);
  });

  it('동일 멱등키 다른 본문 재호출 시 409 IDEMPOTENCY_KEY_REUSED 에러 및 쓰기 0회', async () => {
    setupTxReads({ idemDoc: { request_hash: 'DIFFERENT_HASH' } });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] }));
    expect(res.status).toBe(409);
    expect(writtenSets.length).toBe(0);
  });

  it('재고 부족 시 지시는 성공하고 stockWarnings를 반환한다', async () => {
    setupTxReads({ soData: defaultSo, whQty: 1 });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.stockWarnings).toEqual([{ item_key: 'ITEM-1', available: 1, requested: 3 }]);
    expect(writtenSets.length).toBe(1);
  });

  it('물류 창고 관리 권한이 없으면 403 에러 및 쓰기 0회', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 1 }] }));
    expect(res.status).toBe(403);
    expect(writtenSets.length).toBe(0);
  });

  it('재고 충분(Lists 에 수량 있음) 시 stockWarnings는 빈 배열이다', async () => {
    setupTxReads({ soData: defaultSo, listsQty: 50 });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.stockWarnings).toEqual([]);
    expect(writtenSets.length).toBe(1);
  });

  it('Inventory_Lists 하위에만 품목이 있으면 Lists를 조회해 경고가 발생한다', async () => {
    setupTxReads({ soData: defaultSo, invListQty: 50 });
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'ITEM-1', qty: 3 }] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.stockWarnings).toEqual([{ item_key: 'ITEM-1', available: 0, requested: 3 }]);
    expect(writtenSets.length).toBe(1);
  });
});
