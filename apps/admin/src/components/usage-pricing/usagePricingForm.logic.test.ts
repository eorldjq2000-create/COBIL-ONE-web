import { describe, it, expect } from 'vitest';
import {
  validateFeatureForm,
  detectDirtyFeatures,
  handleToggleCharging,
  buildUpdatePayload,
  CONFIRMATION_MESSAGE,
} from './usagePricingForm.logic';
import { clampUsagePricing } from '@/lib/usage/usagePricingLimits';

describe('usagePricingForm.logic (순수 함수 검증)', () => {
  describe('validateFeatureForm', () => {
    it('정상 범위 숫자 입력 시 검증 통과', () => {
      const res = validateFeatureForm('doc_ai', {
        charging_enabled: false,
        included_per_month: 300,
        coins_per_extra: 1,
      });
      expect(res.valid).toBe(true);
      expect(Object.keys(res.errors)).toHaveLength(0);
    });

    it('범위 밖 숫자 입력 시 오류 반환', () => {
      const res = validateFeatureForm('doc_ai', {
        charging_enabled: false,
        included_per_month: 200000, // max 100000
        coins_per_extra: 0, // min 1
      });
      expect(res.valid).toBe(false);
      expect(res.errors.included_per_month).toBeDefined();
      expect(res.errors.coins_per_extra).toBeDefined();
    });

    it('소수점 숫자 입력 시 정수 오류 반환', () => {
      const res = validateFeatureForm('tax_invoice', {
        charging_enabled: false,
        coins_per_extra: 1.5,
      });
      expect(res.valid).toBe(false);
      expect(res.errors.coins_per_extra).toContain('정수');
    });

    it('과금 활성화(charging_enabled: true) 시 빈 필드 오류 반환', () => {
      const res = validateFeatureForm('waybill_issue', {
        charging_enabled: true,
        included_per_month: null,
        coins_per_extra: '',
      });
      expect(res.valid).toBe(false);
      expect(res.errors.included_per_month).toContain('필요합니다');
      expect(res.errors.coins_per_extra).toContain('필요합니다');
    });
  });

  describe('detectDirtyFeatures', () => {
    const defaults = clampUsagePricing(null);

    it('변경 사항 없으면 빈 배열 반환', () => {
      const dirty = detectDirtyFeatures(defaults, defaults);
      expect(dirty).toHaveLength(0);
    });

    it('charging_enabled 변경 감지', () => {
      const current = {
        ...defaults,
        doc_ai: { ...defaults.doc_ai, charging_enabled: true },
      };
      const dirty = detectDirtyFeatures(defaults, current);
      expect(dirty).toEqual(['doc_ai']);
    });

    it('숫자 필드 변경 감지', () => {
      const current = {
        ...defaults,
        sms_driver: { ...defaults.sms_driver, coins_per_extra: 5 },
      };
      const dirty = detectDirtyFeatures(defaults, current);
      expect(dirty).toEqual(['sms_driver']);
    });
  });

  describe('handleToggleCharging (2단계 확인 로직, 정본 §5 ⑥)', () => {
    it('과금 켜기 첫 번째 클릭: 확인 메시지와 함께 대기 상태 반환', () => {
      const result = handleToggleCharging(false, false);
      expect(result.nextEnabled).toBe(false);
      expect(result.needsConfirmation).toBe(true);
      expect(result.message).toBe(CONFIRMATION_MESSAGE);
      expect(result.message).toBe('이번 달부터 초과분이 코인으로 차감됩니다');
    });

    it('과금 켜기 두 번째 클릭(확인 완료): 활성화 상태 반환', () => {
      const result = handleToggleCharging(false, true);
      expect(result.nextEnabled).toBe(true);
      expect(result.needsConfirmation).toBe(false);
    });

    it('과금 끄기: 확인 없이 즉시 비활성화', () => {
      const result = handleToggleCharging(true, false);
      expect(result.nextEnabled).toBe(false);
      expect(result.needsConfirmation).toBe(false);
    });
  });

  describe('buildUpdatePayload', () => {
    it('변경된 기능만 페이로드로 묶음', () => {
      const current = {
        doc_ai: { charging_enabled: true, included_per_month: '500', coins_per_extra: 2 },
        tax_invoice: { charging_enabled: false },
      } as any;
      const payload = buildUpdatePayload(['doc_ai'], current);
      expect(payload).toEqual({
        doc_ai: { charging_enabled: true, included_per_month: 500, coins_per_extra: 2 },
      });
      expect(payload.tax_invoice).toBeUndefined();
    });
  });
});
