import { describe, expect, it } from 'vitest';
import {
  canOverrideNegativeStock,
  checkNegativeStockOverride,
  NegativeOverrideForbiddenError,
  ReasonRequiredError,
} from './negativeOverride';

describe('negativeOverride module', () => {
  describe('canOverrideNegativeStock', () => {
    it('returns false for 부장 (weight 70)', () => {
      expect(canOverrideNegativeStock({ rank: '부장' })).toBe(false);
    });

    it('returns true for 지점장 (weight 80)', () => {
      expect(canOverrideNegativeStock({ rank: '지점장' })).toBe(true);
    });

    it('returns true for 이사 (weight 90) and 대표 (weight 100)', () => {
      expect(canOverrideNegativeStock({ rank: '이사' })).toBe(true);
      expect(canOverrideNegativeStock({ rank: '대표' })).toBe(true);
    });

    it('returns true for role: master regardless of rank', () => {
      expect(canOverrideNegativeStock({ role: 'master' })).toBe(true);
      expect(canOverrideNegativeStock({ role: 'master', rank: '사원' })).toBe(true);
      expect(canOverrideNegativeStock({ role: 'master', rank: undefined })).toBe(true);
    });

    it('returns false when rank is missing or not recognized', () => {
      expect(canOverrideNegativeStock({})).toBe(false);
      expect(canOverrideNegativeStock(null)).toBe(false);
      expect(canOverrideNegativeStock(undefined)).toBe(false);
      expect(canOverrideNegativeStock({ rank: '알수없음' })).toBe(false);
      expect(canOverrideNegativeStock({ rank: '과장' })).toBe(false);
    });
  });

  describe('checkNegativeStockOverride', () => {
    it('returns false without error when allowNegative is not true', () => {
      expect(checkNegativeStockOverride(false, { rank: '지점장' }, 'SHIPMENT')).toBe(false);
      expect(checkNegativeStockOverride(undefined, { rank: '지점장' }, 'SHIPMENT')).toBe(false);
      expect(checkNegativeStockOverride(null, { rank: '지점장' }, 'SHIPMENT')).toBe(false);
      expect(checkNegativeStockOverride('true', { rank: '지점장' }, 'SHIPMENT')).toBe(false);
    });

    it('throws NegativeOverrideForbiddenError when user does not have permission', () => {
      expect(() =>
        checkNegativeStockOverride(true, { rank: '부장' }, 'SHIPMENT')
      ).toThrow(NegativeOverrideForbiddenError);

      try {
        checkNegativeStockOverride(true, { rank: '팀장' }, 'SHIPMENT');
      } catch (err: any) {
        expect(err.code).toBe('NEGATIVE_OVERRIDE_FORBIDDEN');
        expect(err.status).toBe(403);
      }
    });

    it('throws ReasonRequiredError when reason_code is missing or invalid', () => {
      expect(() =>
        checkNegativeStockOverride(true, { rank: '지점장' }, null)
      ).toThrow(ReasonRequiredError);

      expect(() =>
        checkNegativeStockOverride(true, { rank: '지점장' }, '')
      ).toThrow(ReasonRequiredError);

      expect(() =>
        checkNegativeStockOverride(true, { rank: '지점장' }, 'NOT_A_REASON')
      ).toThrow(ReasonRequiredError);

      try {
        checkNegativeStockOverride(true, { rank: '지점장' }, 'NOT_A_REASON');
      } catch (err: any) {
        expect(err.code).toBe('REASON_REQUIRED');
        expect(err.status).toBe(400);
      }
    });

    it('returns true when user has permission and valid reason code', () => {
      expect(checkNegativeStockOverride(true, { rank: '지점장' }, 'SHIPMENT')).toBe(true);
      expect(checkNegativeStockOverride(true, { role: 'master' }, 'DAMAGE')).toBe(true);
      expect(checkNegativeStockOverride(true, { rank: '대표' }, 'LOSS')).toBe(true);
    });
  });
});
