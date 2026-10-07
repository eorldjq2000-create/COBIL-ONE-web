import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => {
  const stx = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  return {
    verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(), stx,
    assertMonthOpen: vi.fn(), generateDocNumber: vi.fn(async () => 'SR-1'),
    logWORMEvent: vi.fn(async () => ({ logId: 'w', wormHash: 'h' })),
    sdb: { collection: vi.fn(), runTransaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(stx)) },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: m.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWritePermission }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: m.sdb }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: m.generateDocNumber }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: m.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: m.assertMonthOpen,
  AccountingMonthLockedError: class extends Error { readonly status = 409; },
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'TS'), increment: vi.fn((n: number) => n) },
}));

import { POST as returnPost } from '@/app/api/production/return/route';
import { POST as transferPost } from '@/app/api/warehouse/branch-transfer/route';
import { processSalesReturn, computeRequestHash } from '@/services/sales/salesReturn';
import { handleAuditInventory } from '@/services/scm/scm-actions/inventory-audits';
import { handleCreatePostReceiptReturn } from '@/services/scm/scm-actions/quality';

const req = (url: string, body: unknown) => new NextRequest(`http://localhost:3000${url}`, { method: 'POST', body: JSON.stringify(body) });

describe('IV4 재고 경로별 상태·알람 연결', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.checkWritePermission.mockResolvedValue(true);
    m.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C1', user_name: 'U' } });
  });

  it('생산 자재 반납: 품목 status 갱신, 로그에 평균단가 키 없음', async () => {
    const sets: Record<string, unknown>[] = [], ups: Record<string, unknown>[] = [];
    const inv = { id: 'b', item_name: 'Bolt', quantity: 20, safety_stock: 10 };
    const doc = (id: string): Record<string, unknown> => ({ id, ref: { id }, collection: () => ({ doc }), data: () => ({ status: 'COMPLETED', warehouse_id: 'WH', required_materials: [{ name: 'Bolt', required_qty: 10 }] }) });
    m.getAdminDb.mockReturnValue({
      collection: () => ({ doc }),
      runTransaction: async (cb: (t: unknown) => unknown) => cb({
        get: async (r: { id?: string }) => (r.id === 'ORD' ? doc('ORD') && { exists: true, data: () => ({ status: 'COMPLETED', warehouse_id: 'WH', required_materials: [{ name: 'Bolt', required_qty: 10 }] }) } : { docs: [{ id: 'b', ref: { id: 'b' }, data: () => inv }] }),
        set: (_r: unknown, d: Record<string, unknown>) => sets.push(d), update: (_r: unknown, d: Record<string, unknown>) => ups.push(d),
      }),
    });
    const res = await returnPost(req('/api/production/return', { orderId: 'ORD', items: [{ name: 'Bolt', qty: 3 }] }));
    expect(res.status).toBe(200);
    const up = ups.find((u) => u.quantity === 23);
    expect(up?.status).toBeDefined();
    expect(up).not.toHaveProperty('moving_average_cost');
    expect(sets.find((s) => s.reason_code === 'RETURN')).toBeDefined();
  });

  const transferDb = (srcQty: number, destQty: number, ups: { id?: string; d: Record<string, unknown> }[], sets: Record<string, unknown>[]) => {
    const docMock: any = vi.fn(() => ({ collection: vi.fn(() => ({ doc: docMock, where: vi.fn(() => ({ limit: vi.fn(() => ({ isQuery: true })) })) })) }));
    m.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction: vi.fn(async (cb: (t: unknown) => unknown) => cb({
        get: async (r: { isQuery?: boolean }) => (r?.isQuery
          ? { empty: false, docs: [{ ref: { id: 'dest' }, data: () => ({ quantity: destQty, safety_stock: 10 }) }] }
          : { exists: true, data: () => ({ quantity: srcQty, safety_stock: 10, image_url: '' }) }),
        update: (r: { id?: string }, d: Record<string, unknown>) => ups.push({ id: r?.id, d }),
        set: (_r: unknown, d: Record<string, unknown>) => sets.push(d),
      })),
    });
  };
  const xfer = () => transferPost(req('/api/warehouse/branch-transfer', { fromListId: 'A', toListId: 'B', itemId: 'I', sku_code: 'S', item_name: 'N', amount: 5 }));

  it('지점 이동: 출발 창고가 안전재고 아래로 내려가면 status 갱신 + 알람 로그', async () => {
    const ups: { id?: string; d: Record<string, unknown> }[] = [], sets: Record<string, unknown>[] = [];
    transferDb(12, 0, ups, sets);
    expect((await xfer()).status).toBe(200);
    const src = ups.find((u) => u.d.quantity === 7);
    expect(src?.d.status).toBeDefined();
    expect(sets.find((s) => s.is_alarm === true)).toMatchObject({ type: 'OUT', alarm_type: 'LOW_STOCK' });
  });

  it('지점 이동: 도착 창고 status 갱신, 평균단가 키 없음', async () => {
    const ups: { id?: string; d: Record<string, unknown> }[] = [], sets: Record<string, unknown>[] = [];
    transferDb(100, 2, ups, sets);
    expect((await xfer()).status).toBe(200);
    const dest = ups.find((u) => u.d.quantity === 7);
    expect(dest?.d.status).toBeDefined();
    expect(dest?.d).not.toHaveProperty('moving_average_cost');
    expect(sets.find((s) => s.is_alarm)).toBeUndefined();
  });

  it('판매 반품 입고: 창고 품목 status 갱신, 평균단가 키 없음', async () => {
    const shipRef = { id: 'SH-1' }, soRef = { id: 'SO-1', collection: vi.fn(() => ({})) }, returnRef = { id: 'SR_K' }, ledgerRef = { id: 'SALE_SH-1' }, whRef = { id: 'WI' };
    const ups: { ref: unknown; d: Record<string, unknown> }[] = [], sets: { ref: unknown; d: Record<string, unknown> }[] = [];
    m.stx.set.mockImplementation((ref: unknown, d: Record<string, unknown>) => sets.push({ ref, d }));
    m.stx.update.mockImplementation((ref: unknown, d: Record<string, unknown>) => ups.push({ ref, d }));
    const docOf = (id?: string): unknown => (id === 'SH-1' ? shipRef : id === 'SO-1' ? soRef : id === 'SALE_SH-1' ? ledgerRef : id === 'SR_K' ? returnRef : id === 'WI' ? whRef : { id: id || 'x', collection: () => colOf() });
    const colOf = (): unknown => ({ doc: (id?: string) => docOf(id), where: () => ({ where: () => ({ limit: () => ({ q: 1 }) }) }) });
    m.sdb.collection.mockImplementation(() => colOf());
    const ship = { status: 'DELIVERED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1', total_amount: 55000, supply_amount: 50000, vat: 5000, items: [{ item_id: 'I1', item_name: 'P', qty: 5, unit_price: 10000, returned_qty: 0, inventory_item_id: 'WI' }] };
    m.stx.get.mockImplementation(async (t: unknown) => {
      if (t === returnRef) return { exists: false, data: () => null };
      if (t === shipRef) return { exists: true, data: () => ship };
      if (t === soRef) return { exists: true, data: () => ({ branch_id: 'HQ', status: 'DELIVERED', items: [{ item_id: 'I1', quantity: 5, shipped_qty: 5, remaining_qty: 0 }] }) };
      if (t === ledgerRef) return { exists: true, data: () => ({ supply_amount: 50000, vat: 5000 }) };
      if (t === whRef) return { exists: true, data: () => ({ quantity: 50, safety_stock: 10, item_name: 'P' }) };
      if ((t as { q?: number })?.q) return { empty: false, docs: [{ data: () => ({ status: 'POSTED' }) }] };
      return { exists: false, empty: true, docs: [] };
    });
    const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', memo: 'm', restock: true, items: [{ item_id: 'I1', qty: 2 }] };
    await processSalesReturn({ company_code: 'C1', uid: 'u', userName: 'U', userRole: 'user', userBranch: 'HQ', idempotencyKey: 'K', requestHash: computeRequestHash(payload), payload } as never);
    const up = ups.find((u) => u.ref === whRef);
    expect(up?.d.quantity).toBe(52);
    expect(up?.d.status).toBeDefined();
    expect(up?.d).not.toHaveProperty('moving_average_cost');
  });

  const auditCtx = (qty: number, physical: number) => {
    const store = new Map<string, Record<string, unknown>>([['Lists/w/Items/i', { item_name: 'I', quantity: qty, price: 100, safety_stock: 10 }]]);
    const writes: { type: string; d: Record<string, unknown> }[] = [];
    const ref = (path: string): Record<string, unknown> => ({ id: 'x', path, get: async () => ({ exists: store.has(path), data: () => store.get(path) }), collection: (c: string) => ({ doc: (id?: string) => ref(`${path}/${c}/${id || 'x'}`) }) });
    const companyRef = { collection: (c: string) => ({ doc: (id?: string) => ref(`${c}/${id || 'x'}`) }) };
    const adminDb = { runTransaction: async (cb: (t: unknown) => unknown) => cb({
      get: async (r: { get: () => unknown }) => r.get(),
      set: (_r: unknown, d: Record<string, unknown>) => writes.push({ type: 'set', d }),
      update: (_r: unknown, d: Record<string, unknown>) => writes.push({ type: 'update', d }),
    }) };
    return { writes, ctx: { payload: { auditData: { title: 't' }, items: [{ item_id: 'i', list_id: 'w', physical_qty: physical }] }, companyRef, adminDb, uid: 'a', company_code: 'C1' } };
  };

  it('실사 감소: status 갱신 + 로그 알람', async () => {
    const { writes, ctx } = auditCtx(12, 5);
    await handleAuditInventory(ctx as never);
    expect(writes.find((w) => w.d.quantity === 5 && w.type === 'update')?.d.status).toBeDefined();
    expect(writes.find((w) => w.d.type === 'OUT')?.d).toMatchObject({ is_alarm: true, alarm_type: 'LOW_STOCK' });
  });

  it('실사 증가: status 갱신, 평균단가 키 없음, 알람 없음', async () => {
    const { writes, ctx } = auditCtx(5, 30);
    await handleAuditInventory(ctx as never);
    const up = writes.find((w) => w.d.quantity === 30 && w.type === 'update');
    expect(up?.d.status).toBeDefined();
    expect(up?.d).not.toHaveProperty('moving_average_cost');
    expect(writes.find((w) => w.d.type === 'IN')?.d).not.toHaveProperty('is_alarm');
  });

  it('품질(입고 후) 반품: 안전재고 아래로 내려가면 update 에 status, 로그에 is_alarm', async () => {
    const returnRef = { id: 'RET-1' }, poRef = { id: 'PO-1', collection: vi.fn(() => ({ id: 'pi' })) }, whRef = { id: 'WH-1' }, itemRef = { id: 'IT' }, txRef = { id: 'TX' };
    const sets: { ref: unknown; d: Record<string, unknown> }[] = [], ups: { ref: unknown; d: Record<string, unknown> }[] = [];
    const tx = {
      get: vi.fn(async (r: unknown) => (r === whRef ? { exists: true, data: () => ({ is_deleted: false }) } : r === itemRef ? { exists: true, data: () => ({ quantity: 12, item_name: 'P', safety_stock: 10 }) } : r === poRef ? { exists: true, data: () => ({ supplier_id: 'S', items: [] }) } : { exists: false, empty: true, docs: [] })),
      set: vi.fn((ref: unknown, d: Record<string, unknown>) => sets.push({ ref, d })), update: vi.fn((ref: unknown, d: Record<string, unknown>) => ups.push({ ref, d })),
    };
    const companyRef = { collection: (n: string) => (n === 'PurchaseOrders' ? { doc: () => poRef } : n === 'Inventory_Lists' ? { doc: () => whRef } : n === 'Inventory_Transactions' ? { doc: () => txRef } : n === 'Lists' ? { doc: () => ({ collection: () => ({ doc: () => itemRef, where: () => ({ limit: () => ({ q: 1 }) }) }) }) } : { doc: () => ({ id: n === 'Returns' ? returnRef.id : 'o' }), where: () => ({ where: () => ({ limit: () => ({ q: 2 }) }) }) }) };
    const adminDb = { collection: vi.fn(), runTransaction: async (cb: (t: unknown) => unknown) => cb(tx) };
    const res = await handleCreatePostReceiptReturn({ payload: { order_id: 'PO-1', item_id: 'IT', qty: 5, warehouse_id: 'WH-1' }, companyRef, adminDb, uid: 'u', company_code: 'C1' } as never);
    expect(res.status).toBe(200);
    expect(ups.find((u) => u.ref === itemRef)?.d).toMatchObject({ quantity: 7 });
    expect(ups.find((u) => u.ref === itemRef)?.d.status).toBeDefined();
    expect(sets.find((s) => s.ref === txRef)?.d).toMatchObject({ type: 'OUT', is_alarm: true, alarm_type: 'LOW_STOCK' });
  });
});
