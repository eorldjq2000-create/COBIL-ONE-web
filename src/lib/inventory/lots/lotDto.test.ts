import { describe, it, expect } from 'vitest';
import { normalizeLotLines, computeShipmentLotRequestHash } from './lotDto';
import { computeShipmentRequestHash } from '@/lib/logistics/shipmentIdempotency';

describe('lotDto (D19 · D20 · normalizeLotLines)', () => {
  it('필수 조건 ④: 줄에 lot_unassigned_qty 키가 있으면 값(0 포함)에 상관없이 400 LOT_UNASSIGNED_NOT_ALLOWED 를 낸다', () => {
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lot_unassigned_qty: 0 }])).toThrow('LOT_UNASSIGNED_NOT_ALLOWED');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lot_unassigned_qty: 5 }])).toThrow('LOT_UNASSIGNED_NOT_ALLOWED');
  });

  it('lots 안에 모르는 키가 있으면 400 을 낸다', () => {
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: 5, unknownKey: 123 } as any] }])).toThrow('LOT_UNKNOWN_FIELD');
  });

  it('lot_id 유효성: 빈값, 65자, 한글 등은 400 을 낸다', () => {
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: '', qty: 5 }] }])).toThrow('LOT_ID_INVALID');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'A'.repeat(65), qty: 5 }] }])).toThrow('LOT_ID_INVALID');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: '로트123', qty: 5 }] }])).toThrow('LOT_ID_INVALID');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'lot with space', qty: 5 }] }])).toThrow('LOT_ID_INVALID');
  });

  it('qty 유효성: 0, 음수, 소수, 문자열 등은 400 을 낸다', () => {
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: 0 }] }])).toThrow('LOT_QTY_INVALID');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: -3 }] }])).toThrow('LOT_QTY_INVALID');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: 2.5 }] }])).toThrow('LOT_QTY_INVALID');
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: '5' as any }] }])).toThrow('LOT_QTY_INVALID');
  });

  it('한 줄 안에 같은 lot_id 가 중복되면 400 LOT_DUP_IN_LINE 을 낸다', () => {
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: 2 }, { lot_id: 'L1', qty: 3 }] }])).toThrow('LOT_DUP_IN_LINE');
  });

  it('줄 LOT 합이 줄 qty 를 초과하면 400 을 낸다', () => {
    expect(() => normalizeLotLines([{ item_key: 'A', qty: 5, lots: [{ lot_id: 'L1', qty: 4 }, { lot_id: 'L2', qty: 3 }] }])).toThrow('LOT_QTY_EXCEEDED');
  });

  it('옛 items 형식 본문에 lots 가 있으면 400 을 낸다', () => {
    expect(() => normalizeLotLines({ items: [{ item_id: 'A', lots: [{ lot_id: 'L1', qty: 1 }] }] })).toThrow('LOT_INPUT_INVALID');
  });

  it('최상위에 lot_ack 등 오타 키가 있으면 400 을 낸다', () => {
    expect(() => normalizeLotLines({ lines: [], lot_ack: true } as any)).toThrow('LOT_UNKNOWN_FIELD');
  });

  it('lot_override_reason 이 공백만 있거나 200자를 초과하면 400 을 낸다', () => {
    expect(() => normalizeLotLines({ lines: [], lot_override_reason: '   ' })).toThrow('LOT_OVERRIDE_REASON_INVALID');
    expect(() => normalizeLotLines({ lines: [], lot_override_reason: 'A'.repeat(201) })).toThrow('LOT_OVERRIDE_REASON_INVALID');
  });

  it('여러 줄에 걸친 동일 lot_id 는 요청 전체에서 합산된다', () => {
    const res = normalizeLotLines([
      { item_key: 'A', qty: 10, lots: [{ lot_id: 'L1', qty: 3 }, { lot_id: 'L2', qty: 2 }] },
      { item_key: 'B', qty: 10, lots: [{ lot_id: 'L1', qty: 4 }, { lot_id: 'L3', qty: 1 }] },
    ]);
    expect(res.aggregatedLots).toEqual([
      { lot_id: 'L1', qty: 7 },
      { lot_id: 'L2', qty: 2 },
      { lot_id: 'L3', qty: 1 },
    ]);
  });

  it('D20 해시: LOT 없는 요청은 기존 computeShipmentRequestHash 결과와 동일하다', () => {
    const payload = {
      salesOrderId: 'SO-100',
      warehouseId: 'WH-01',
      lines: [{ item_key: 'ITEM-1', qty: 5 }, { item_key: 'ITEM-2', qty: 10 }],
    };
    const baseHash = computeShipmentRequestHash(payload);
    const lotHash = computeShipmentLotRequestHash(payload);
    expect(lotHash).toBe(baseHash);
  });

  it('D20 해시: lots 순서만 다른 두 요청은 동일한 해시를 반환한다', () => {
    const payload1 = {
      salesOrderId: 'SO-100',
      warehouseId: 'WH-01',
      lines: [{ item_key: 'ITEM-1', qty: 10, lots: [{ lot_id: 'L-B', qty: 3 }, { lot_id: 'L-A', qty: 7 }] }],
    };
    const payload2 = {
      salesOrderId: 'SO-100',
      warehouseId: 'WH-01',
      lines: [{ item_key: 'ITEM-1', qty: 10, lots: [{ lot_id: 'L-A', qty: 7 }, { lot_id: 'L-B', qty: 3 }] }],
    };
    expect(computeShipmentLotRequestHash(payload1)).toBe(computeShipmentLotRequestHash(payload2));
  });

  it('D20 해시: lot_ack_unassigned 가 다른 요청은 다른 해시를 반환한다', () => {
    const p1 = {
      salesOrderId: 'SO-100',
      warehouseId: 'WH-01',
      lines: [{ item_key: 'ITEM-1', qty: 10, lots: [{ lot_id: 'L1', qty: 5 }] }],
      lot_ack_unassigned: true,
    };
    const p2 = { ...p1, lot_ack_unassigned: false };
    expect(computeShipmentLotRequestHash(p1)).not.toBe(computeShipmentLotRequestHash(p2));
  });
});
