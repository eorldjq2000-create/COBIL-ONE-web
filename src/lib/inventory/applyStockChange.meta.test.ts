import { describe, it, expect, vi } from 'vitest';
import { applyStockChangeInTx, createStockTxBuffer } from './applyStockChange';

describe('applyStockChange.meta — lotMeta 및 이동 기록 공통 필드 검증', () => {
  const cc = 'COMP-1';
  const whId = 'WH-1';
  const itemId = 'ITEM-1';
  const nowMs = Date.UTC(2026, 9, 10, 1, 0, 0); // 2026-10-10

  const makeMockTx = () => {
    const writes: Array<{ type: string; path: string; data: any }> = [];
    return {
      writes,
      tx: {
        update: vi.fn((ref: any, data: any) => { writes.push({ type: 'update', path: ref?.path || '', data }); }),
        set: vi.fn((ref: any, data: any) => { writes.push({ type: 'set', path: ref?.path || '', data }); }),
      },
    };
  };

  const itemRef = {
    id: itemId,
    path: `Companies/${cc}/Lists/${whId}/Items/${itemId}`,
    parent: { parent: { id: whId } },
  };

  const baseItem = {
    id: itemId,
    item_name: '테스트 품목',
    quantity: 100,
    lot_assigned_qty: 30,
    lot_tracked: true,
    is_food: false,
  };

  const baseLot = {
    id: 'LOT-1',
    lot_number: 'L-001',
    lot_scheme: 'V2',
    lot_remaining_qty: 30,
    hold_qty: 0,
    expiration_date: '2026-12-31',
    inventory_item_id: itemId,
    warehouse_id: whId,
  };

  const lotCtx = { lots: [baseLot] };

  it('lotMeta 가 이동 기록에 합쳐지고 공통 필드(at, month, inventory_item_id, warehouse_id)가 설정된다', () => {
    const { tx, writes } = makeMockTx();
    const buffer = createStockTxBuffer();

    applyStockChangeInTx(tx, buffer, {
      itemRef,
      item: baseItem,
      prevQty: 100,
      nextQty: 90,
      lotPurpose: 'SALE',
      lotPlan: { consumes: [{ lot_id: 'LOT-1', qty: 10 }] },
      lotCtx,
      actor: { uid: 'user-123', role: 'admin' },
      nowMs,
      lotMeta: {
        shipment_id: 'SHP-001',
        shipment_no: 'SH-2026-001',
        sales_order_id: 'SO-100',
        client_id: 'CL-01',
        client_name: '거래처A',
        shipped_date: '2026-10-10',
        by_name: '관리자',
        branch_uid: 'HQ',
      },
    });

    const movWrite = writes.find((w) => w.path.includes('LotMovements'));
    expect(movWrite).toBeDefined();
    expect(movWrite!.data).toMatchObject({
      purpose: 'SALE',
      by: 'user-123',
      inventory_item_id: itemId,
      warehouse_id: whId,
      shipment_id: 'SHP-001',
      shipment_no: 'SH-2026-001',
      sales_order_id: 'SO-100',
      client_id: 'CL-01',
      client_name: '거래처A',
      shipped_date: '2026-10-10',
      by_name: '관리자',
      branch_uid: 'HQ',
      month: '2026-10',
      type: 'OUT',
      company_code: cc,
    });
    expect(movWrite!.data.at).toBeInstanceOf(Date);
  });

  it('lotMeta 보다 가드 값(...m)이 우선한다', () => {
    const { tx, writes } = makeMockTx();
    const buffer = createStockTxBuffer();

    applyStockChangeInTx(tx, buffer, {
      itemRef,
      item: baseItem,
      prevQty: 100,
      nextQty: 90,
      lotPurpose: 'SALE',
      lotPlan: { consumes: [{ lot_id: 'LOT-1', qty: 10 }] },
      lotCtx,
      actor: { uid: 'user-123', role: 'admin' },
      nowMs,
      lotMeta: {
        type: 'FORGED_TYPE',
        is_food: true,
      },
    });

    const movWrite = writes.find((w) => w.path.includes('LotMovements'));
    expect(movWrite).toBeDefined();
    expect(movWrite!.data.type).toBe('OUT');
    expect(movWrite!.data.is_food).toBe(false);
  });

  it('lotMeta 가 없는 다른 감소 경로도 at·month·inventory_item_id·warehouse_id 를 기본으로 갖는다', () => {
    const { tx, writes } = makeMockTx();
    const buffer = createStockTxBuffer();

    applyStockChangeInTx(tx, buffer, {
      itemRef,
      item: baseItem,
      prevQty: 100,
      nextQty: 90,
      lotPurpose: 'DIRECT_OUT',
      lotPlan: { consumes: [{ lot_id: 'LOT-1', qty: 10 }] },
      lotCtx,
      actor: { uid: 'user-999', role: 'user' },
      nowMs,
    });

    const movWrite = writes.find((w) => w.path.includes('LotMovements'));
    expect(movWrite).toBeDefined();
    expect(movWrite!.data).toMatchObject({
      purpose: 'DIRECT_OUT',
      by: 'user-999',
      inventory_item_id: itemId,
      warehouse_id: whId,
      month: '2026-10',
      type: 'OUT_DIRECT',
      company_code: cc,
    });
    expect(movWrite!.data.at).toBeInstanceOf(Date);
  });
});
