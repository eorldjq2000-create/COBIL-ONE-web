import { describe, expect, it, vi } from 'vitest';
import {
  prepareLotInboundInTx,
  writeLotInboundInTx,
  type PreparedLotInbound,
} from './lotInbound';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS'), increment: vi.fn((n) => n) },
}));

describe('lotInbound kind tests (L3b)', () => {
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

  it('기본값(inboundKind 미지정) -> PURCHASE 회귀 불변', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const prep = await prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, lot_assigned_qty: 0 },
      goodQty: 5, lots: [{ lot_number: 'LOT-DEF', qty: 5, expiration_date: '2026-12-31' }], nowMs,
    });
    writeLotInboundInTx(tx, db, prep, {
      company_code: cc, warehouseId: whId, itemId, itemName: '품목', inboundId: 'INB-DEF', uid: 'u1', nowMs,
    });
    const lotSet = tx.sets.find((s) => s.data.lot_scheme === 'V2');
    expect(lotSet?.data.inbound_kind).toBe('PURCHASE');
    expect(lotSet?.data.inbound_refs[0].kind).toBe('PURCHASE');
    const movSet = tx.sets.find((s) => s.data.type === 'IN');
    expect(movSet?.data.purpose).toBe('INBOUND');
  });

  it('PRODUCTION 지정 -> 신규 및 기존 LOT 에 PRODUCTION 기록', async () => {
    const txNew = makeMockTx(), db = makeMockDb();
    const prepNew = await prepareLotInboundInTx(txNew, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, lot_assigned_qty: 0 },
      goodQty: 10, lots: [{ lot_number: 'LOT-PRD', qty: 10, expiration_date: '2026-12-31' }], nowMs,
      inboundKind: 'PRODUCTION',
    });
    writeLotInboundInTx(txNew, db, prepNew, {
      company_code: cc, warehouseId: whId, itemId, itemName: '완제품', inboundId: 'ORD-100', uid: 'u1', nowMs,
      inboundKind: 'PRODUCTION',
    });
    const lotSet = txNew.sets.find((s) => s.data.lot_scheme === 'V2');
    expect(lotSet?.data.inbound_kind).toBe('PRODUCTION');
    expect(lotSet?.data.inbound_refs[0].kind).toBe('PRODUCTION');
    expect(lotSet?.data.inbound_refs[0].ref_id).toBe('ORD-100');

    // 기존 LOT 재입고
    const txExist = makeMockTx();
    const prepExist: PreparedLotInbound = {
      lotsCreated: [{ lot_id: 'LOT_EXIST', lot_number: 'LOT-PRD' }],
      unassigned: false, goodQty: 5, isFood: false, skipLegacy: true,
      lines: [{
        lotDocId: 'LOT_EXIST', lot_number: 'LOT-PRD', qty: 5, exists: true,
        existingData: {
          lot_remaining_qty: 10, quantity: 10,
          inbound_refs: [{ kind: 'PRODUCTION', ref_id: 'ORD-099', qty: 10 }],
        },
      }],
    };
    writeLotInboundInTx(txExist, db, prepExist, {
      company_code: cc, warehouseId: whId, itemId, itemName: '완제품', inboundId: 'ORD-100', uid: 'u1', nowMs,
      inboundKind: 'PRODUCTION',
    });
    expect(txExist.updates).toHaveLength(1);
    const updatedRefs = txExist.updates[0].data.inbound_refs;
    expect(updatedRefs).toHaveLength(2);
    expect(updatedRefs[1].kind).toBe('PRODUCTION');
    expect(updatedRefs[1].ref_id).toBe('ORD-100');
  });

  it('MANUAL 지정 -> 신규 및 기존 LOT 에 MANUAL 기록', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const prep = await prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, lot_assigned_qty: 0 },
      goodQty: 8, lots: [{ lot_number: 'LOT-MAN', qty: 8, expiration_date: '2026-12-31' }], nowMs,
      inboundKind: 'MANUAL',
    });
    writeLotInboundInTx(tx, db, prep, {
      company_code: cc, warehouseId: whId, itemId, itemName: '수동품목', inboundId: 'TX-MAN-1', uid: 'u1', nowMs,
      inboundKind: 'MANUAL',
    });
    const lotSet = tx.sets.find((s) => s.data.lot_scheme === 'V2');
    expect(lotSet?.data.inbound_kind).toBe('MANUAL');
    expect(lotSet?.data.inbound_refs[0].kind).toBe('MANUAL');
    expect(lotSet?.data.inbound_refs[0].ref_id).toBe('TX-MAN-1');
  });

  it('QMS LOT 에 inboundKind 전달 시 v2Fields 에 반영', async () => {
    const tx = makeMockTx(), db = makeMockDb();
    const prep = await prepareLotInboundInTx(tx, db, {
      company_code: cc, warehouseId: whId, itemId, itemSnapshot: { lot_tracked: true, lot_assigned_qty: 0 },
      goodQty: 7, lots: [{ lot_number: 'LOT-QMS', qty: 7 }], qmsLotId: 'QMS-LOT-1', inboundId: 'REF-QMS',
      nowMs, inboundKind: 'PRODUCTION',
    });
    expect(prep.v2Fields?.inbound_kind).toBe('PRODUCTION');
    expect(prep.v2Fields?.inbound_refs[0].kind).toBe('PRODUCTION');
  });
});
