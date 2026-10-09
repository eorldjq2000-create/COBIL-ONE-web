import { describe, it, expect } from 'vitest';
import {
  FX_CURRENCIES,
  computeKrwAmount,
  buildFxPayloadFields,
} from './fxCollection.logic';

describe('fxCollection.logic', () => {
  describe('FX_CURRENCIES', () => {
    it('통화 목록 5개를 정의한다', () => {
      expect(FX_CURRENCIES).toEqual(['USD', 'EUR', 'JPY', 'CNY', 'GBP']);
      expect(FX_CURRENCIES.length).toBe(5);
    });
  });

  describe('computeKrwAmount', () => {
    it('USD 1,000 × 1,385.5 = 1,385,500 계산', () => {
      const result = computeKrwAmount('USD', 1000, 1385.5);
      expect(result).toBe(1385500);
    });

    it('JPY 10,000 × 905(100엔당) = 90,500 계산', () => {
      const result = computeKrwAmount('JPY', 10000, 905);
      expect(result).toBe(90500);
    });

    it('반올림이 정상 동작한다', () => {
      // 100 * 1385.55 = 138555
      expect(computeKrwAmount('USD', 10, 1385.55)).toBe(13856);
      expect(computeKrwAmount('USD', 10, 1385.44)).toBe(13854);
    });

    it('0, 음수, NaN 입력 시 null을 반환한다', () => {
      expect(computeKrwAmount('USD', 0, 1385.5)).toBeNull();
      expect(computeKrwAmount('USD', -100, 1385.5)).toBeNull();
      expect(computeKrwAmount('USD', 100, 0)).toBeNull();
      expect(computeKrwAmount('USD', 100, -1385.5)).toBeNull();
      expect(computeKrwAmount('USD', Number.NaN, 1385.5)).toBeNull();
      expect(computeKrwAmount('USD', 100, Number.NaN)).toBeNull();
    });
  });

  describe('buildFxPayloadFields', () => {
    it('외화 모드가 아니면 null을 반환한다', () => {
      expect(buildFxPayloadFields(null)).toBeNull();
      expect(buildFxPayloadFields({ is_fx: false })).toBeNull();
      expect(buildFxPayloadFields({ is_fx: false, foreign_amount: 1000, booking_rate: 1300, settlement_rate: 1350 })).toBeNull();
    });

    it('외화 모드 정상 입력 시 payload 객체를 반환한다', () => {
      const payload = buildFxPayloadFields({
        is_fx: true,
        currency: 'USD',
        foreign_amount: '1000',
        booking_rate: '1300',
        settlement_rate: '1350',
      });
      expect(payload).toEqual({
        foreign_amount: 1000,
        booking_rate: 1300,
        settlement_rate: 1350,
        currency: 'USD',
      });
    });

    it('booking_rate 빈 값일 때 throw한다', () => {
      expect(() => {
        buildFxPayloadFields({
          is_fx: true,
          currency: 'USD',
          foreign_amount: '1000',
          booking_rate: '',
          settlement_rate: '1350',
        });
      }).toThrow();
    });

    it('세 숫자 중 하나라도 양수가 아니면 throw한다', () => {
      expect(() => {
        buildFxPayloadFields({
          is_fx: true,
          currency: 'USD',
          foreign_amount: '0',
          booking_rate: '1300',
          settlement_rate: '1350',
        });
      }).toThrow();

      expect(() => {
        buildFxPayloadFields({
          is_fx: true,
          currency: 'USD',
          foreign_amount: '-10',
          booking_rate: '1300',
          settlement_rate: '1350',
        });
      }).toThrow();

      expect(() => {
        buildFxPayloadFields({
          is_fx: true,
          currency: 'USD',
          foreign_amount: '100',
          booking_rate: '0',
          settlement_rate: '1350',
        });
      }).toThrow();

      expect(() => {
        buildFxPayloadFields({
          is_fx: true,
          currency: 'USD',
          foreign_amount: '100',
          booking_rate: '1300',
          settlement_rate: '-5',
        });
      }).toThrow();
    });
  });
});
