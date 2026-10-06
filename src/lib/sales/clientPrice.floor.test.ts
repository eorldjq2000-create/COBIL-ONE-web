import { describe, it, expect } from 'vitest';
import {
  calculateDiscountedPrice,
  generateDiscountNote,
} from './clientPrice';

describe('clientPrice.floor — 할인율 환산 끝전 절사(Math.floor) 및 근거 메모 테스트', () => {
  describe('calculateDiscountedPrice 끝전 절사(원 미만 버림)', () => {
    it('9,999원 기준 10% 할인 시 8,999.1원 → 8,999원 절사', () => {
      expect(calculateDiscountedPrice(9999, 10)).toBe(8999);
    });

    it('10,001원 기준 10% 할인 시 9,000.9원 → 9,000원 절사', () => {
      expect(calculateDiscountedPrice(10001, 10)).toBe(9000);
    });

    it('333원 기준 10% 할인 시 299.7원 → 299원 절사', () => {
      expect(calculateDiscountedPrice(333, 10)).toBe(299);
    });

    it('100원 기준 33.33% 할인 시 66.67원 → 66원 절사', () => {
      expect(calculateDiscountedPrice(100, 33.33)).toBe(66);
    });

    it('1원 기준 10% 할인 시 0.9원 → 0원 절사', () => {
      expect(calculateDiscountedPrice(1, 10)).toBe(0);
    });

    it('할인율 0% 또는 음수일 때 기준가 그대로 반환', () => {
      expect(calculateDiscountedPrice(15000, 0)).toBe(15000);
      expect(calculateDiscountedPrice(15000, -5)).toBe(15000);
    });

    it('할인율 100% 또는 초과 시 0 반환', () => {
      expect(calculateDiscountedPrice(15000, 100)).toBe(0);
      expect(calculateDiscountedPrice(15000, 120)).toBe(0);
    });

    it('기준가가 음수이거나 비정상 수치일 때 0 반환', () => {
      expect(calculateDiscountedPrice(-1000, 10)).toBe(0);
      expect(calculateDiscountedPrice(NaN, 10)).toBe(0);
    });
  });

  describe('generateDiscountNote — 환산 근거 메모 생성', () => {
    it('기준가, 할인율, 환산 금액으로 형식화된 근거 메모 문자열 생성', () => {
      const note = generateDiscountNote(9999, 10, 8999);
      expect(note).toBe('기준가 9,999원 -10% → 8,999원 (등록 시점 환산)');
    });

    it('15,000원 20% 할인 근거 메모 생성', () => {
      const note = generateDiscountNote(15000, 20, 12000);
      expect(note).toBe('기준가 15,000원 -20% → 12,000원 (등록 시점 환산)');
    });
  });
});
