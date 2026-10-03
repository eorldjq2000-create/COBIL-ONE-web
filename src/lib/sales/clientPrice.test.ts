import { describe, it, expect } from 'vitest';
import {
  priceDocId,
  itemPriceKey,
  isValidDateString,
  addDays,
  calculateDiscountedPrice,
  resolvePeriod,
  applyPeriod,
  ClientPriceError,
  PricePeriod,
} from './clientPrice';

describe('clientPrice — 순수 단가 계산 및 기간 관리 모듈', () => {
  describe('priceDocId & itemPriceKey', () => {
    it('priceDocId는 clientId와 itemKey를 URI 인코딩하여 파이프로 결합', () => {
      expect(priceDocId('client/1', 'M:SKU/100')).toBe('client%2F1|M%3ASKU%2F100');
    });

    it('itemPriceKey: 마스터 품목 우선 매핑', () => {
      expect(itemPriceKey({ id: 'item1', sku_code: 'SKU-001' })).toBe('M:SKU-001');
      expect(itemPriceKey({ id: 'item2' })).toBe('M:item2');
    });

    it('itemPriceKey: 자체 품목코드(F 키) 매핑 및 유효성 검증', () => {
      expect(itemPriceKey(null, 'BOLT-9')).toBe('F:BOLT-9');
      expect(itemPriceKey(null, 'f:custom_part')).toBe('F:CUSTOM_PART');
      expect(() => itemPriceKey(null, 'bad code with space!')).toThrow(ClientPriceError);
      expect(() => itemPriceKey(null, 'a'.repeat(45))).toThrow(ClientPriceError);
    });
  });

  describe('날짜 계산 및 유효성 검증 (addDays, isValidDateString)', () => {
    it('달력상 존재하지 않는 날짜(예: 2026-02-30)는 false', () => {
      expect(isValidDateString('2026-02-30')).toBe(false);
      expect(isValidDateString('2026-02-28')).toBe(true);
      expect(isValidDateString('invalid')).toBe(false);
    });

    it('윤년 2월 28일 + 1일은 2월 29일', () => {
      expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
      expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    });

    it('월말 및 연말 날짜 가감', () => {
      expect(addDays('2026-03-31', 1)).toBe('2026-04-01');
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
      expect(addDays('2026-10-01', -1)).toBe('2026-09-30');
    });
  });

  describe('할인율 계산 (calculateDiscountedPrice)', () => {
    it('기준가 대비 N% 할인 시 정수 원으로 반올림 환산', () => {
      expect(calculateDiscountedPrice(1500, 20)).toBe(1200);
      expect(calculateDiscountedPrice(1000, 15)).toBe(850);
      expect(calculateDiscountedPrice(333, 10)).toBe(300); // 333 * 0.9 = 299.7 -> 300
    });
  });

  describe('resolvePeriod — 유효 단가 판정', () => {
    const periods: PricePeriod[] = [
      { version: 1, unit_price: 1000, valid_from: '2026-01-01', valid_to: '2026-05-31' },
      { version: 2, unit_price: 1200, valid_from: '2026-06-01', valid_to: '2026-12-31' },
      { version: 3, unit_price: 1500, valid_from: '2027-01-01', valid_to: null },
    ];

    it('시작일 및 종료일 당일 포함 판정', () => {
      expect(resolvePeriod(periods, '2026-01-01')?.unit_price).toBe(1000);
      expect(resolvePeriod(periods, '2026-05-31')?.unit_price).toBe(1000);
      expect(resolvePeriod(periods, '2026-06-01')?.unit_price).toBe(1200);
    });

    it('유효 기간 범위 밖이면 null', () => {
      expect(resolvePeriod(periods, '2025-12-31')).toBeNull();
    });

    it('무기한(valid_to null) 기간 판정', () => {
      expect(resolvePeriod(periods, '2027-05-10')?.unit_price).toBe(1500);
    });
  });

  describe('applyPeriod — 기간 등록 및 수정 규칙', () => {
    const today = '2026-10-03';

    it('새로운 무기한 기간 등록 시 기존 열린 기간을 시작일 전날로 자동 종료(AUTO_CLOSE)', () => {
      const existing: PricePeriod[] = [
        { version: 1, unit_price: 1000, valid_from: '2026-01-01', valid_to: null },
      ];
      const res = applyPeriod(
        existing,
        { unit_price: 1200, valid_from: '2026-11-01', valid_to: null },
        today,
        2
      );
      expect(res.autoClosedPeriod).toBeDefined();
      expect(res.autoClosedPeriod?.valid_to).toBe('2026-10-31');
      expect(res.periods).toHaveLength(2);
      expect(res.updatedPeriod.unit_price).toBe(1200);
    });

    it('기간 겹침 시 PRICE_PERIOD_OVERLAP 에러 발생', () => {
      const existing: PricePeriod[] = [
        { version: 1, unit_price: 1000, valid_from: '2026-01-01', valid_to: '2026-12-31' },
      ];
      expect(() =>
        applyPeriod(
          existing,
          { unit_price: 1200, valid_from: '2026-06-01', valid_to: '2027-06-30' },
          today,
          2
        )
      ).toThrow(ClientPriceError);
    });

    it('시작된 기간의 단가/시작일 소급 수정 불가 (Review #2)', () => {
      const existing: PricePeriod[] = [
        { version: 1, unit_price: 1000, valid_from: '2026-09-01', valid_to: '2026-12-31' },
      ];
      // 단가 변경 시도 -> 에러
      expect(() =>
        applyPeriod(
          existing,
          { unit_price: 900, valid_from: '2026-09-01', valid_to: '2026-12-31' },
          today,
          2,
          1
        )
      ).toThrow(ClientPriceError);

      // 시작일 변경 시도 -> 에러
      expect(() =>
        applyPeriod(
          existing,
          { unit_price: 1000, valid_from: '2026-08-01', valid_to: '2026-12-31' },
          today,
          2,
          1
        )
      ).toThrow(ClientPriceError);

      // 종료일 단축은 허용
      const res = applyPeriod(
        existing,
        { unit_price: 1000, valid_from: '2026-09-01', valid_to: '2026-11-30', note: '조기 종료' },
        today,
        2,
        1
      );
      expect(res.updatedPeriod.valid_to).toBe('2026-11-30');
      expect(res.updatedPeriod.note).toBe('조기 종료');
    });

    it('유효하지 않은 단가 범위(0 또는 음수, 10억 초과) 거부', () => {
      expect(() =>
        applyPeriod([], { unit_price: 0, valid_from: '2026-10-01' }, today, 1)
      ).toThrow(ClientPriceError);
      expect(() =>
        applyPeriod([], { unit_price: -100, valid_from: '2026-10-01' }, today, 1)
      ).toThrow(ClientPriceError);
      expect(() =>
        applyPeriod([], { unit_price: 1_000_000_001, valid_from: '2026-10-01' }, today, 1)
      ).toThrow(ClientPriceError);
    });
  });
});
