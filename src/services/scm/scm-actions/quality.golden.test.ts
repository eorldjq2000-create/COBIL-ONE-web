import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS', increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn().mockResolvedValue('AUTO'), resolveEntryStatus: vi.fn().mockReturnValue('POSTED'),
}));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true), AccountingMonthLockedError: class extends Error {},
}));
vi.mock('./qualityHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./qualityHelpers')>();
  return {
    ...actual,
    checkReturnJournalCap: vi.fn().mockResolvedValue({ allowed: false, reason: 'EXCEEDS_BOOKED_PURCHASE' }),
  };
});

import { handleCreatePostReceiptReturn } from './quality';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('quality — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let transaction: any, adminDb: any, companyRef: any;

  const makeDocRef = (path: string, id: string) => ({ id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`) });
  const makeColRef = (path: string) => ({
    path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: () => ({ where: () => ({ limit: () => ({ _q: 'PJ' }) }), limit: () => ({ empty: true, docs: [] }) }),
  });

  const whRef = makeDocRef('Companies/COMP-A/Inventory_Lists/WH-1', 'WH-1');
  const poRef = makeDocRef('Companies/COMP-A/PurchaseOrders/PO-1', 'PO-1');
  const returnRef = makeDocRef('Companies/COMP-A/Returns/RET-1', 'RET-1');
  const whItem1Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'ITEM-1');
  const poItemsSubRef = makeDocRef('Companies/COMP-A/PurchaseOrders/PO-1/Items', 'Items');

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    transaction = {
      get: vi.fn(),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      delete: vi.fn(),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction)),
      collection: (name: string) => (name === 'Users' ? { doc: () => ({ get: vi.fn(async () => ({ exists: false, data: () => ({}) })) }) } : makeColRef(name)),
    };
    companyRef = {
      collection: (name: string) => {
        if (name === 'PurchaseOrders') return { doc: () => poRef };
        if (name === 'Returns') return { doc: () => returnRef };
        if (name === 'Inventory_Lists') return { doc: () => whRef };
        if (name === 'Lists') {
          return {
            doc: (whId: string) => ({
              collection: (sub: string) => (sub === 'Items' ? {
                doc: (id: string) => (id === 'ITEM-1' ? whItem1Ref : makeDocRef(`Companies/COMP-A/Lists/${whId}/Items/${id}`, id)),
                where: () => ({ limit: () => ({ empty: true, docs: [] }) }),
              } : makeColRef(`Companies/COMP-A/Lists/${whId}/${sub}`)),
            }),
          };
        }
        return makeColRef(`Companies/COMP-A/${name}`);
      },
    };
  });

  const getCtx = (payloadOverrides: Record<string, unknown> = {}, userData?: Record<string, unknown>) => ({
    payload: {
      order_id: 'PO-1', warehouse_id: 'WH-1', item_id: 'ITEM-1', qty: 2, reason: '불량 반품', ...payloadOverrides,
    },
    companyRef, adminDb, uid: 'user-1', company_code: 'COMP-A', userData,
  });

  it('정상', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      if (ref === whItem1Ref) return { exists: true, data: () => ({ quantity: 20, item_name: '부품1', safety_stock: 5 }) };
      if (ref === poRef) return { exists: true, data: () => ({ supplier_id: 'SUPP-1', supplier_name: '공급사A', branch_id: 'HQ' }) };
      if (ref === poItemsSubRef || ref.path === 'Companies/COMP-A/PurchaseOrders/PO-1/Items') {
        return { empty: false, docs: [{ data: () => ({ item_id: 'ITEM-1', unit_price: 1500, item_name: '부품1' }) }] };
      }
      return { exists: false, empty: true, docs: [] };
    });

    const res = await handleCreatePostReceiptReturn(getCtx({}, { branch_uid: 'HQ' }) as any);
    expect(res.status).toBe(200);

    expect(writes).toEqual([
      {
        op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1',
        data: { quantity: 18, status: '정상', updated_at: 'SENTINEL_TS' },
      },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT',
          quantity: 2, previous_quantity: 20, new_quantity: 18, created_at: 'SENTINEL_TS', created_by: 'user-1',
          memo: '입고 후 반품', branch_uid: 'HQ',
        },
      },
      {
        op: 'set', path: 'Companies/COMP-A/Returns/RET-1',
        data: {
          return_type: 'POST_RECEIPT', status: 'COMPLETED', source_inbound: null, order_id: 'PO-1', item_id: 'ITEM-1',
          qty: 2, reason: '불량 반품', warehouse_id: 'WH-1', processed_by: 'user-1', processed_at: expect.any(String),
          created_at: expect.any(String), supplier_id: 'SUPP-1', unit_price: 1500, amount: 3000,
          journal_skipped_reason: 'EXCEEDS_BOOKED_PURCHASE', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('품목 없음(qty 0 기준)', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      return { exists: false, empty: true, docs: [] };
    });

    const res = await handleCreatePostReceiptReturn(getCtx() as any);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('재고가 부족합니다');
    expect(writes).toEqual([]);
  });

  it('보류 초과 → 거절', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      if (ref === whItem1Ref) return { exists: true, data: () => ({ quantity: 10, qc_hold_qty: 9, item_name: '부품1' }) };
      return { exists: false, empty: true, docs: [] };
    });

    const res = await handleCreatePostReceiptReturn(getCtx({ qty: 2 }) as any);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('재고가 부족합니다');
    expect(writes).toEqual([]);
  });
});
