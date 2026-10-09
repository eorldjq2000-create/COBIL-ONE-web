import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleInboundCheck } from './shipments';
import * as inboundQuality from '@/lib/qms/inboundQuality';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS'), increment: vi.fn((n) => n) } }));
vi.mock('@/lib/db/processConfirmShipment', () => ({ processConfirmShipment: vi.fn() }));
vi.mock('@/lib/finance/postingMode', () => ({ getPostingMode: vi.fn().mockResolvedValue('AUTO'), resolveEntryStatus: vi.fn().mockReturnValue('POSTED') }));
vi.mock('@/lib/finance/monthLock', () => ({ assertMonthOpen: vi.fn().mockResolvedValue(true), AccountingMonthLockedError: class extends Error {} }));
vi.mock('./purchaseJournal', () => ({ preparePurchaseJournal: vi.fn().mockReturnValue({ skipped: 'NO_UNIT_PRICE', missing: [] }), recordPurchaseJournal: vi.fn() }));

describe('L3a handleInboundCheck LOT tests', () => {
  let transaction: any, adminDb: any, companyRef: any, lotsStore: Map<string, any>;
  const whRef = { id: 'WH-1' }, poRef = { id: 'PO-1', collection: vi.fn() }, poSub = { id: 'po-items-sub' }, specDoc = { exists: true, data: () => ({ version: 1, active: true }) };

  beforeEach(() => {
    vi.clearAllMocks();
    lotsStore = new Map<string, any>();
    const sets: any[] = [], updates: any[] = [];
    transaction = {
      get: vi.fn(async (r: any) => ({ exists: false, empty: true, docs: [] })),
      set: vi.fn((r: any, d: any) => { sets.push({ ref: r, data: d }); if (r?.id) lotsStore.set(r.id, d); }),
      update: vi.fn((r: any, d: any) => { updates.push({ ref: r, data: d }); if (r?.id && lotsStore.has(r.id)) lotsStore.set(r.id, { ...lotsStore.get(r.id), ...d }); }),
      sets, updates,
    };
    const mockWhere: any = (field?: string, op?: string, val?: string) => ({ isQuery: true, field, val, where: mockWhere, limit: vi.fn(() => ({ isQuery: true, field, val })), get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) });
    adminDb = {
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn((docId?: string) => ({ id: docId || 'AUTO_LOT', get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) })), where: mockWhere, limit: vi.fn(() => ({ isQuery: true })) })) })) })),
    };
    poRef.collection.mockImplementation((s: string) => (s === 'Items' ? poSub : {}));
    companyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'PurchaseOrders') return { doc: vi.fn(() => poRef) };
        if (name === 'InboundOrders') return { doc: vi.fn((id?: string) => ({ id: id || 'INB-100', get: vi.fn().mockResolvedValue({ exists: false }) })) };
        if (name === 'qms_specs') return { doc: vi.fn(() => ({ id: 'SPEC-1', get: vi.fn().mockResolvedValue(specDoc) })) };
        if (name === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn((id: string) => ({ id, ref: { id } })), where: mockWhere })) })) };
        return { doc: vi.fn((id?: string) => ({ id: id || name, collection: name })), where: mockWhere };
      }),
    };
  });

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: 'PO-1', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }], ...payloadOverrides },
    companyRef, adminDb, uid: 'user-1', company_code: 'COMP-A',
  });

  const expectZeroWrites = (res: any, status: number) => {
    expect(res.status).toBe(status);
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  };

  const setupMock = (m: { id: string; tracked?: boolean; food?: boolean; assigned?: number; mismatch?: boolean; qms?: boolean; skuId?: string }) => {
    const itemData = { quantity: 10, lot_tracked: m.tracked ?? false, is_food: m.food ?? false, lot_assigned_qty: m.assigned ?? 0, lot_counter_mismatch: m.mismatch ?? false, moving_average_cost: 100, item_name: '품목1' };
    vi.spyOn(inboundQuality, 'planQmsInbound').mockResolvedValue(m.qms ? { qmsSubscribed: true, itemSpecs: { [m.id]: { specId: 'SPEC-1', version: 1 } } } : { qmsSubscribed: true, itemSpecs: {} });
    transaction.get.mockImplementation(async (r: any) => {
      if (r === whRef || r?.id === 'WH-1') return { exists: true, data: () => ({ is_deleted: false }) };
      if (r === poRef || r?.id === 'PO-1') return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'S1' }) };
      if (r === poSub || r?.id === 'po-items-sub') return { empty: false, docs: [{ id: m.skuId || m.id, data: () => ({ item_id: m.skuId || m.id, quantity: 50, received_qty: 0, unit_price: 100 }) }] };
      if (r?.id === m.id) return { exists: true, data: () => itemData };
      if (r?.id === 'SPEC-1') return specDoc;
      if (r?.isQuery) {
        if (r.field === 'sku_code' && m.skuId) return { empty: false, docs: [{ ref: { id: m.id }, exists: true, data: () => itemData }] };
        const stored = Array.from(lotsStore.values()).find((d: any) => d.inventory_item_id === m.id);
        const docKey = Array.from(lotsStore.keys()).find((k) => k.startsWith('LOTV2_'));
        if (stored && docKey) return { empty: false, docs: [{ id: docKey, data: () => stored }] };
        return { empty: true, docs: [] };
      }
      if (typeof r?.id === 'string' && r.id.startsWith('LOTV2_')) {
        const stored = lotsStore.get(r.id);
        return stored ? { exists: true, data: () => stored } : { exists: false, data: () => undefined };
      }
      return { exists: false, empty: true, docs: [] };
    });
  };

  it('새 번호 -> V2 문서 set, IN 1건, lot_assigned_qty +qty', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'LOT-N1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lots_created).toHaveLength(1);
    const v2 = transaction.sets.find((s: any) => s.data?.lot_scheme === 'V2');
    expect(v2?.data.lot_remaining_qty).toBe(10);
    const mov = transaction.sets.find((s: any) => s.data?.lot_id && s.data?.type === 'IN');
    expect(mov?.data.purpose).toBe('INBOUND');
  });

  it('같은 번호 재입고 -> 같은 문서에 누적(LOTV2_ 같음), inbound_refs 2개', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'LOT-S1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any);
    const docId = Array.from(lotsStore.keys()).find((k) => k.startsWith('LOTV2_'))!;
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 10 });
    const res2 = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 5, defect_qty: 0, lots: [{ lot_number: 'LOT-S1', qty: 5, expiration_date: '2026-12-31' }] }] }) as any);
    expect(res2.status).toBe(200);
    const u = transaction.updates.find((x: any) => x.ref?.id === docId);
    expect(u?.data.lot_remaining_qty).toBe(15);
    expect(u?.data.inbound_refs).toHaveLength(2);
  });

  it('같은 번호 다른 기한 400 (쓰기 0)', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    const origGet = transaction.get;
    transaction.get = vi.fn(async (r: any) => {
      if (typeof r?.id === 'string' && r.id.startsWith('LOTV2_')) return { exists: true, data: () => ({ expiration_date: '2026-11-11' }) };
      return origGet(r);
    });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'LOT-D1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any), 400);
  });

  it('나누기 2줄 합 = 입고량, 합 다르면 400 (쓰기 0)', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 6, expiration_date: '2026-12-31' }, { lot_number: 'L2', qty: 3, expiration_date: '2026-12-31' }] }] }) as any), 400);
    const ok = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 6, expiration_date: '2026-12-31' }, { lot_number: 'L2', qty: 4, expiration_date: '2026-12-31' }] }] }) as any);
    expect(ok.status).toBe(200);
  });

  it('식품 기한 빈칸 400 FOOD_EXPIRY_REQUIRED (쓰기 0) & 기한 지남 400 (쓰기 0)', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, food: true, assigned: 0 });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 10 }] }] }) as any), 400);
    setupMock({ id: 'ITEM-1', tracked: true, food: false, assigned: 0 });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 10, expiration_date: '2020-01-01' }] }] }) as any), 400);
  });

  it('번호 빈칸 -> 서버 생성', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ qty: 10, expiration_date: '2026-12-31' }] }] }) as any);
    expect(res.status).toBe(200);
    expect((await res.json()).lots_created[0].lot_number).toMatch(/^L\d{8}-[A-Z0-9]{4}$/);
  });

  it('LOT 품목 lots 없음 -> lot_unassigned_inbound 포함, LOT 쓰기 0', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [] }] }) as any);
    expect(res.status).toBe(200);
    expect((await res.json()).lot_unassigned_inbound).toContain('ITEM-1');
    expect(transaction.sets.some((s: any) => s.data?.lot_scheme === 'V2')).toBe(false);
    expect(transaction.sets.some((s: any) => s.data?.lot_id && s.data?.type === 'IN')).toBe(false);
  });

  it('LOT 품목 아님 + lots -> 400 LOT_NOT_TRACKED (쓰기 0)', async () => {
    setupMock({ id: 'ITEM-1', tracked: false, assigned: 0 });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 10 }] }] }) as any), 400);
  });

  it('카운터 불일치 품목 + lots -> 409 (쓰기 0) / lots 없음 -> 통과', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, mismatch: true, assigned: 10 });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any), 409);
    const pass = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }] }) as any);
    expect(pass.status).toBe(200);
  });

  it('품질 검사 대상 줄 lots 1개 -> LOT_{inboundId}_{idx} 에 V2 필드 병합 & IN 1건', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, qms: true, assigned: 0 });
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'IGN', qty: 10, expiration_date: '2026-12-31' }] }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.sets.some((s: any) => typeof s.ref?.id === 'string' && s.ref.id.startsWith('LOTV2_'))).toBe(false);
    const qmsLot = transaction.sets.find((s: any) => typeof s.ref?.id === 'string' && s.ref.id.startsWith('LOT_INB-100_'));
    expect(qmsLot?.data.quality_status).toBe('PENDING_INSPECTION');
    expect(qmsLot?.data.lot_scheme).toBe('V2');
    const mov = transaction.sets.find((s: any) => s.data?.lot_id === qmsLot.ref.id);
    expect(mov?.data.type).toBe('IN');
  });

  it('검사 대상 줄 lots 2개 400 (쓰기 0) & 구독 회사 비검사 품목 + lots -> 옛 문서 0, V2 문서 1', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, qms: true, assigned: 0 });
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 5, expiration_date: '2026-12-31' }, { lot_number: 'L2', qty: 5, expiration_date: '2026-12-31' }] }] }) as any), 400);
    setupMock({ id: 'ITEM-1', tracked: true, qms: false, assigned: 0 });
    const ok = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any);
    expect(ok.status).toBe(200);
    expect(transaction.sets.find((s: any) => typeof s.ref?.id === 'string' && s.ref.id.startsWith('LOT_INB-100_'))).toBeUndefined();
    expect(transaction.sets.find((s: any) => s.data?.lot_scheme === 'V2')).toBeDefined();
  });

  it('같은 inbound_key 재요청 -> LOT 쓰기 0 (멱등)', async () => {
    setupMock({ id: 'ITEM-1', tracked: true, assigned: 0 });
    transaction.get = vi.fn(async (r: any) => (r?.id === 'IB_KEY-1' ? { exists: true, data: () => ({ request_hash: 'f3775cb8051ad456b4b8261177350598c0c4e37db57fbbc549c8e68a1402b503' }) } : { exists: false, docs: [] }));
    expectZeroWrites(await handleInboundCheck(getCtx({ inbound_key: 'KEY-1', items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'L1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any), 200);
  });

  it('요청 item_id 가 SKU 코드이고 창고 문서 id 가 다른 품목에 LOT 입고 2회 -> 두 번째도 200·같은 LOTV2_ 문서 누적·409 없음', async () => {
    setupMock({ id: 'WH-DOC-ITEM-99', skuId: 'SKU-TEST-99', tracked: true, assigned: 0 });
    const res1 = await handleInboundCheck(getCtx({ items: [{ item_id: 'SKU-TEST-99', good_qty: 10, defect_qty: 0, lots: [{ lot_number: 'LOT-SKU-1', qty: 10, expiration_date: '2026-12-31' }] }] }) as any);
    expect(res1.status).toBe(200);
    const docId = Array.from(lotsStore.keys()).find((k) => k.startsWith('LOTV2_'))!;
    expect(lotsStore.get(docId)?.inventory_item_id).toBe('WH-DOC-ITEM-99');

    setupMock({ id: 'WH-DOC-ITEM-99', skuId: 'SKU-TEST-99', tracked: true, assigned: 10 });
    const res2 = await handleInboundCheck(getCtx({ items: [{ item_id: 'SKU-TEST-99', good_qty: 5, defect_qty: 0, lots: [{ lot_number: 'LOT-SKU-1', qty: 5, expiration_date: '2026-12-31' }] }] }) as any);
    expect(res2.status).toBe(200);
    const u = transaction.updates.find((x: any) => x.ref?.id === docId);
    expect(u?.data.lot_remaining_qty).toBe(15);
  });
});
