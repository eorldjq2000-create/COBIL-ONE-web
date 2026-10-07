import { describe, it, expect } from 'vitest';
import { buildStockChange, StockChangeInput } from './stockChange';

describe('buildStockChange', () => {
  it('안전재고 10: prev 10 -> new 9 알람 발생', () => {
    const res = buildStockChange({ prevQty: 10, newQty: 9, safety: 10, prevAvg: 1000, itemName: '베어링' });
    expect(res.itemPatch.status).toBe('부족');
    expect(res.txPatch).toEqual({
      is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
      alarm_message: '베어링 재고 부족: 9개 (안전재고 10개)',
    });
  });

  it('prev 9 -> 8 알람 없음 (이미 부족 상태)', () => {
    const res = buildStockChange({ prevQty: 9, newQty: 8, safety: 10, prevAvg: 1000, itemName: '베어링' });
    expect(res.itemPatch.status).toBe('부족');
    expect(res.txPatch).toEqual({});
  });

  it('prev 12 -> 0 품절 알람 (부족 아님)', () => {
    const res = buildStockChange({ prevQty: 12, newQty: 0, safety: 10, prevAvg: 1000, itemName: '베어링' });
    expect(res.itemPatch.status).toBe('품절');
    expect(res.txPatch).toEqual({
      is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '베어링 품절',
    });
  });

  it('prev 0 -> -2 알람 없음 (이미 품절)', () => {
    const res = buildStockChange({ prevQty: 0, newQty: -2, safety: 10, prevAvg: 1000, itemName: '베어링' });
    expect(res.itemPatch.status).toBe('품절');
    expect(res.txPatch).toEqual({});
  });

  it('증가 5 -> 20 알람 없음·상태 정상', () => {
    const res = buildStockChange({ prevQty: 5, newQty: 20, safety: 10, prevAvg: 1000, itemName: '베어링' });
    expect(res.itemPatch.status).toBe('정상');
    expect(res.txPatch).toEqual({});
  });

  it('safety 0 존중', () => {
    const resPos = buildStockChange({ prevQty: 1, newQty: 1, safety: 0, prevAvg: 1000, itemName: '볼트' });
    expect(resPos.itemPatch.status).toBe('정상');

    const resZero = buildStockChange({ prevQty: 5, newQty: 0, safety: 0, prevAvg: 1000, itemName: '볼트' });
    expect(resZero.itemPatch.status).toBe('품절');
    expect(resZero.txPatch).toEqual({
      is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '볼트 품절',
    });
  });

  it('safety undefined·NaN·abc·-1 -> 10 기본값 fallback', () => {
    for (const val of [undefined, NaN, 'abc', -1]) {
      const res = buildStockChange({ prevQty: 10, newQty: 9, safety: val, prevAvg: 1000, itemName: '너트' });
      expect(res.itemPatch.status).toBe('부족');
      expect(res.txPatch).toEqual({
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '너트 재고 부족: 9개 (안전재고 10개)',
      });
    }
  });

  it('입고 단가 null -> moving_average_cost 키 없음', () => {
    const res = buildStockChange({
      prevQty: 10, newQty: 15, safety: 10, prevAvg: 1000, itemName: '와셔',
      inbound: { qty: 5, unitCost: null },
    });
    expect('moving_average_cost' in res.itemPatch).toBe(false);
  });

  it('단가 0 -> 평균 반영 (무상 입고)', () => {
    const res = buildStockChange({
      prevQty: 10, newQty: 20, safety: 10, prevAvg: 1000, itemName: '와셔',
      inbound: { qty: 10, unitCost: 0 },
    });
    expect(res.itemPatch.moving_average_cost).toBe(500);
  });

  it('prevAvg 없음 + 입고 -> 입고단가', () => {
    const res = buildStockChange({
      prevQty: 0, newQty: 10, safety: 10, prevAvg: undefined, itemName: '신규자재',
      inbound: { qty: 10, unitCost: 1500 },
    });
    expect(res.itemPatch.moving_average_cost).toBe(1500);
  });

  it('prev 음수에서 입고', () => {
    const res = buildStockChange({
      prevQty: -5, newQty: 5, safety: 10, prevAvg: 500, itemName: '마이너스품목',
      inbound: { qty: 10, unitCost: 2000 },
    });
    expect(res.itemPatch.moving_average_cost).toBe(2000);
  });

  it('출고에 inbound 넣어도 평균 키 없음', () => {
    const res = buildStockChange({
      prevQty: 10, newQty: 8, safety: 10, prevAvg: 1000, itemName: '와셔',
      inbound: { qty: 5, unitCost: 2000 },
    });
    expect('moving_average_cost' in res.itemPatch).toBe(false);
  });

  it('결과에 undefined 값 없음', () => {
    const res = buildStockChange({ prevQty: 10, newQty: 12, safety: 10, prevAvg: 1000, itemName: '자재' });
    for (const val of Object.values(res.itemPatch)) {
      expect(val).not.toBeUndefined();
    }
    for (const val of Object.values(res.txPatch)) {
      expect(val).not.toBeUndefined();
    }
  });

  it('입력 객체 동일성·값 불변', () => {
    const input: StockChangeInput = Object.freeze({
      prevQty: 10, newQty: 9, safety: 10, prevAvg: 1000, itemName: '불변품목',
      inbound: Object.freeze({ qty: 5, unitCost: 1200 }),
    });
    const snapshotBefore = JSON.stringify(input);
    const res = buildStockChange(input);
    expect(JSON.stringify(input)).toBe(snapshotBefore);
    expect(res.itemPatch.status).toBe('부족');
  });
});
