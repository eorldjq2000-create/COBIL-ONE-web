import { describe, expect, it } from 'vitest';
import {
  safetyOf,
  shortageQty,
  prQuantity,
  buildPrBody,
  canCreatePr,
  ShortagePrRow,
} from './shorts.logic';

describe('shorts.logic', () => {
  describe('safetyOf', () => {
    it('유한 양수만 반환하고 그 외는 null을 반환한다', () => {
      expect(safetyOf(undefined)).toBeNull();
      expect(safetyOf(null)).toBeNull();
      expect(safetyOf(0)).toBeNull();
      expect(safetyOf(-1)).toBeNull();
      expect(safetyOf('10')).toBeNull();
      expect(safetyOf(NaN)).toBeNull();
      expect(safetyOf(5)).toBe(5);
    });
  });

  describe('shortageQty', () => {
    it('재고 3, 안전 10일 때 부족 수량 7을 반환한다', () => {
      expect(shortageQty(3, 10)).toBe(7);
    });

    it('재고 12, 안전 10일 때 부족 수량 0을 반환한다', () => {
      expect(shortageQty(12, 10)).toBe(0);
    });

    it('음수 재고일 때 안전재고 전체 수량을 반환한다', () => {
      expect(shortageQty(-5, 10)).toBe(10);
    });

    it('안전재고 미설정(null)일 때 null을 반환한다', () => {
      expect(shortageQty(3, null)).toBeNull();
    });
  });

  describe('prQuantity', () => {
    it('0, null, 음수 또는 미설정이면 최소 1을 반환한다', () => {
      expect(prQuantity(0)).toBe(1);
      expect(prQuantity(null)).toBe(1);
      expect(prQuantity({ itemId: 'item-1', name: '자재', shortage: 0 })).toBe(1);
      expect(prQuantity({ itemId: 'item-2', name: '자재', shortage: null })).toBe(1);
    });

    it('양수의 부족 수량이 있으면 그 값을 반환한다', () => {
      expect(prQuantity(7)).toBe(7);
      expect(prQuantity({ itemId: 'item-1', name: '자재', shortage: 7 })).toBe(7);
    });
  });

  describe('buildPrBody', () => {
    it('51개 입력 시 최대 50개까지만 슬라이스하고 title, reason, needed_by(+7일)를 구성한다', () => {
      const rows: ShortagePrRow[] = Array.from({ length: 51 }, (_, i) => ({
        itemId: `item-${i + 1}`,
        name: `품목 ${i + 1}`,
        shortage: i === 0 ? 0 : 5,
      }));

      const body = buildPrBody(rows, '2026-12-28');

      expect(body.title).toBe('부족재고 보충 2026-12-28');
      expect(body.reason).toBe('부족재고 화면에서 생성');
      expect(body.needed_by).toBe('2027-01-04');
      expect(body.items.length).toBe(50);
      expect(body.items[0]).toEqual({
        item_id: 'item-1',
        item_name: '품목 1',
        quantity: 1,
      });
      expect(body.items[1]).toEqual({
        item_id: 'item-2',
        item_name: '품목 2',
        quantity: 5,
      });
    });
  });

  describe('canCreatePr', () => {
    it('선택된 항목이 1~50개일 때만 true를 반환한다', () => {
      expect(canCreatePr([])).toBe(false);
      expect(canCreatePr(new Array(1).fill({}))).toBe(true);
      expect(canCreatePr(new Array(50).fill({}))).toBe(true);
      expect(canCreatePr(new Array(51).fill({}))).toBe(false);
    });
  });
});
