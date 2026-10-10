import { describe, expect, it, vi } from 'vitest';
import {
  prepareLotInboundInTx,
  prepareLotInboundForItems,
  writeLotInboundInTx,
  summarizeLotInbound,
  type PreparedLotInbound,
} from './lotInbound';
import { LotGuardError } from './lotGuard';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS'), increment: vi.fn((n) => n) },
}));

describe('lotInbound unit tests', () => {
  const cc = 'COMP_TEST', whId = 'WH_1', itemId = 'ITEM_1', nowMs = 1770000000000;

  function makeMockTx(docsMap: Record<string, any> = {}) {
    const sets: any[] = [], updates: any[] = [];
    return {
      get: vi.fn(async (ref: any) => (docsMap[ref?.id] ? { exists: true, data: (): any => docsMap[ref?.id] } : { exists: false, data: (): any => undefined, docs: [] })),
      set: vi.fn((ref: any, data: any) => sets.push({ ref, data })),
      update: vi.fn((ref: any, data: any) => updates.push({ ref, data })),
      sets, updates,
    };
  }

  function makeMockDb() {
    return {
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => ({
          id,
          collection: vi.fn(() => {
            const query: any = {
              doc: vi.fn((docId?: string) => ({ id: docId || 'AUTO_ID' })),
              limit: vi.fn(() => ({ id: 'Q' })),
            };
            query.where = vi.fn().mockReturnValue(query);
            return query;
          }),
        })),
      })),
    };
  }

  it('LOT 품목 아님 + lots -> 400 LOT_NOT_TRACKED', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const call = () => prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: false },
      goodQty: 10, lots: [{ lot_number: 'LOT-A', qty: 10 }], nowMs,
    });
    await expect(call()).rejects.toThrow(LotGuardError);
    try { await call(); } catch (e: any) {
      expect(e.code).toBe('LOT_NOT_TRACKED');
      expect(e.status).toBe(400);
    }
  });

  it('LOT 품목 + lots 없음 -> unassigned: true, lotsCreated 빈 배열', async () => {
    const prep = await prepareLotInboundInTx(makeMockTx(), makeMockDb(), {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true },
      goodQty: 10, lots: [], nowMs,
    });
    expect(prep.unassigned).toBe(true);
    expect(prep.lotsCreated).toEqual([]);
    expect(prep.lotPlan).toBeUndefined();
  });

  it('새 번호 입고 -> V2 문서 set 및 LotMovements IN 1건 기록', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const prep = await prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, lot_assigned_qty: 0 },
      goodQty: 10, lots: [{ lot_number: 'LOT-001', qty: 10, expiration_date: '2026-12-31' }], nowMs,
    });
    expect(prep.lotsCreated).toHaveLength(1);
    expect(prep.lotPlan?.adds).toHaveLength(1);
    expect(prep.lines[0].exists).toBe(false);

    writeLotInboundInTx(tx, db, prep, {
      company_code: cc, warehouseId: whId, itemId, itemName: '품목1',
      inboundId: 'INB-100', uid: 'user-1', nowMs,
    });
    expect(tx.sets).toHaveLength(2);
    const lotSet = tx.sets.find((s) => s.data.lot_scheme === 'V2');
    expect(lotSet?.data.lot_number).toBe('LOT-001');
    expect(lotSet?.data.lot_remaining_qty).toBe(10);
    expect(lotSet?.data.quality_status).toBe('RELEASED');
    const movSet = tx.sets.find((s) => s.data.type === 'IN');
    expect(movSet?.data.purpose).toBe('INBOUND');
    expect(movSet?.data.qty).toBe(10);
    expect(movSet?.data.ref_id).toBe('INB-100');
  });

  it('같은 번호 재입고 -> 같은 문서 누적 및 inbound_refs 추가', async () => {
    const tx = makeMockTx({
      LOTV2_existing: {
        lot_scheme: 'V2', lot_number: 'LOT-EXIST', lot_remaining_qty: 5, quantity: 5,
        expiration_date: '2026-12-31', inbound_refs: [{ kind: 'PURCHASE', ref_id: 'INB-OLD', qty: 5 }],
      },
    });
    const prep: PreparedLotInbound = {
      lotsCreated: [{ lot_id: 'LOTV2_existing', lot_number: 'LOT-EXIST' }],
      unassigned: false, goodQty: 10, isFood: false, skipLegacy: true,
      lines: [{
        lotDocId: 'LOTV2_existing', lot_number: 'LOT-EXIST', qty: 10, expiration_date: '2026-12-31',
        exists: true, existingData: { lot_remaining_qty: 5, quantity: 5, inbound_refs: [{ kind: 'PURCHASE', ref_id: 'INB-OLD', qty: 5 }] },
      }],
    };
    writeLotInboundInTx(tx, makeMockDb(), prep, {
      company_code: cc, warehouseId: whId, itemId, itemName: '품목1',
      inboundId: 'INB-NEW', uid: 'user-1', nowMs,
    });
    expect(tx.updates).toHaveLength(1);
    expect(tx.updates[0].data.lot_remaining_qty).toBe(15);
    expect(tx.updates[0].data.inbound_refs).toHaveLength(2);
    expect(tx.updates[0].data.inbound_refs[1].ref_id).toBe('INB-NEW');
    expect(tx.sets).toHaveLength(1);
  });

  it('같은 번호 다른 기한 -> 400 LOT_EXPIRY_MISMATCH', async () => {
    const db = makeMockDb();
    const tx = {
      get: vi.fn(async (r: any) => (r?.id?.startsWith('LOTV2_') ? { exists: true, data: (): any => ({ expiration_date: '2026-12-31' }) } : { exists: false, docs: [] })),
      set: vi.fn(), update: vi.fn(),
    };
    await expect(prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, lot_assigned_qty: 5 },
      goodQty: 5, lots: [{ lot_number: 'LOT-DIFF-EXP', qty: 5, expiration_date: '2026-11-30' }], nowMs,
    })).rejects.toThrow(LotGuardError);
  });

  it('품질 검사 대상 줄 -> lots 2개 이상 400 QMS_LOT_SINGLE', async () => {
    await expect(prepareLotInboundInTx(makeMockTx(), makeMockDb(), {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true },
      goodQty: 10, lots: [{ lot_number: 'L1', qty: 5 }, { lot_number: 'L2', qty: 5 }],
      qmsLotId: 'LOT_INB-1_0', nowMs,
    })).rejects.toThrow(LotGuardError);
  });

  it('품질 검사 대상 줄 -> lots 1개, v2Fields 병합 및 LotMovements 1건만 기록', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const prep = await prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, is_food: true },
      goodQty: 10, lots: [{ lot_number: 'L1', qty: 10, expiration_date: '2026-12-31' }],
      qmsLotId: 'LOT_INB-1_0', nowMs,
    });
    expect(prep.v2Fields?.lot_scheme).toBe('V2');
    expect(prep.v2Fields?.is_food).toBe(true);
    expect(prep.lotPlan?.adds[0].lot_id).toBe('LOT_INB-1_0');

    writeLotInboundInTx(tx, db, prep, {
      company_code: cc, warehouseId: whId, itemId, itemName: '검사품목',
      inboundId: 'INB-1', uid: 'user-1', nowMs,
    });
    expect(tx.updates).toHaveLength(0);
    expect(tx.sets).toHaveLength(1);
    expect(tx.sets[0].data.lot_id).toBe('LOT_INB-1_0');
    expect(tx.sets[0].data.purpose).toBe('INBOUND');
  });

  it('summarizeLotInbound 요약 정상 동작', () => {
    const rawItems = [{ item_id: 'IT1' }, { item_id: 'IT2' }, { item_id: 'IT3' }];
    const lotPreps: PreparedLotInbound[] = [
      { lotsCreated: [{ lot_id: 'L1', lot_number: 'N1' }], unassigned: false, goodQty: 10, isFood: false, skipLegacy: true, lines: [] },
      { lotsCreated: [], unassigned: true, goodQty: 5, isFood: false, skipLegacy: false, lines: [] },
      { lotsCreated: [{ lot_id: 'LQ', lot_number: 'NQ' }], unassigned: false, goodQty: 8, isFood: true, skipLegacy: false, v2Fields: { lot_scheme: 'V2' }, lines: [] },
    ];
    const sum = summarizeLotInbound(rawItems, lotPreps);
    expect(sum.skipLegacyItemIds.has('IT1')).toBe(true);
    expect(sum.unassigned).toEqual(['IT2']);
    expect(sum.v2ByItem['IT3']).toEqual({ lot_scheme: 'V2' });
    expect(sum.lotsCreated).toHaveLength(2);
  });

  it('prepareLotInboundForItems 다중 품목 일괄 준비 및 요약 정상 반환', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const whItemReadResults = new Map<string, any>();
    whItemReadResults.set('IT1', { ref: { id: 'WH-DOC-1' }, exists: true, snapDoc: { data: () => ({ lot_tracked: true, lot_assigned_qty: 0 }) } });
    whItemReadResults.set('IT2', { ref: { id: 'WH-DOC-2' }, exists: true, snapDoc: { data: () => ({ lot_tracked: false }) } });
    const res = await prepareLotInboundForItems(tx, db, {
      rawItems: [
        { item_id: 'IT1', good_qty: 10, lots: [{ lot_number: 'L-1', qty: 10, expiration_date: '2026-12-31' }] },
        { item_id: 'IT2', good_qty: 5 },
      ],
      whItemReadResults, inboundRef: { id: 'INB-10' }, company_code: cc, whId,
    });
    expect(res.lotPreps).toHaveLength(2);
    expect(res.lotsCreated).toHaveLength(1);
    expect(res.skipLegacyItemIds.has('IT1')).toBe(true);
  });
});
