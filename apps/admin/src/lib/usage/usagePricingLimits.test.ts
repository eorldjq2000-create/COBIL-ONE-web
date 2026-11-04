import { describe, it, expect } from 'vitest';
import {
  USAGE_FEATURE_KEYS,
  USAGE_PRICING_LIMITS,
  clampUsagePricing,
  validateUsagePricingPayload,
} from './usagePricingLimits';

describe('usagePricingLimits (정본 §3 표 & USG-0 동기화 규격)', () => {
  it('기능 8개 키 목록 일치', () => {
    expect(USAGE_FEATURE_KEYS).toEqual([
      'waybill_issue',
      'parcel_tracking',
      'parcel_tracking_manual',
      'tax_invoice',
      'doc_ai',
      'doc_ai_convert',
      'trade_doc',
      'sms_driver',
    ]);
  });

  it('USAGE_PRICING_LIMITS 고정 JSON 스냅샷 일치 (고객 앱 USG-0과 동일 바이트 보장)', () => {
    const serialized = JSON.stringify(USAGE_PRICING_LIMITS);
    const EXPECTED_SNAPSHOT =
      '{"waybill_issue":{"label":"택배 운송장 발행","unit":"발행 건(박스) 1개","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"parcel_tracking":{"label":"택배 배송 추적","unit":"송장 1건","model":"count_only","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"parcel_tracking_manual":{"label":"택배 수동 추적","unit":"지금 조회 1회","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"tax_invoice":{"label":"전자세금계산서","unit":"전송 문서 1장","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}},"doc_ai":{"label":"사내문서 AI 질문","unit":"질문 1건","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":100000,"integer":true},"coins_per_extra":{"min":1,"max":100,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":300,"coins_per_extra":1}},"doc_ai_convert":{"label":"사내문서 AI 변환","unit":"변환 쪽수 1쪽","model":"capped_consent","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":100,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":1000,"coins_per_extra":1}},"trade_doc":{"label":"무역 서류 인식","unit":"서류 추출 1건","model":"per_unit_trial","fields":{"coins_per_doc":{"min":1,"max":1000,"integer":true},"page_limit":{"min":1,"max":100,"integer":true},"extra_page_coins":{"min":0,"max":100,"integer":true},"free_trial_docs":{"min":0,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"coins_per_doc":10,"page_limit":20,"extra_page_coins":1,"free_trial_docs":10}},"sms_driver":{"label":"배차 문자","unit":"문자 1통","model":"included_monthly","fields":{"included_per_month":{"min":0,"max":1000000,"integer":true},"coins_per_extra":{"min":1,"max":1000,"integer":true}},"defaults":{"charging_enabled":false,"included_per_month":null,"coins_per_extra":null}}}';
    expect(serialized).toBe(EXPECTED_SNAPSHOT);
  });

  describe('clampUsagePricing', () => {
    it('문서 없음(null/undefined) 시 코드 기본값 반환 (charging_enabled는 false)', () => {
      const clamped = clampUsagePricing(null);
      expect(clamped.waybill_issue).toEqual({
        charging_enabled: false,
        included_per_month: null,
        coins_per_extra: null,
      });
      expect(clamped.doc_ai).toEqual({
        charging_enabled: false,
        included_per_month: 300,
        coins_per_extra: 1,
      });
      expect(clamped.trade_doc).toEqual({
        charging_enabled: false,
        coins_per_doc: 10,
        page_limit: 20,
        extra_page_coins: 1,
        free_trial_docs: 10,
      });
    });

    it('범위 밖/타입 틀림은 기본값으로 클램프하고 charging_enabled는 true일 때만 참', () => {
      const clamped = clampUsagePricing({
        doc_ai: {
          charging_enabled: 'yes' as any,
          included_per_month: -5,
          coins_per_extra: 99999,
        },
        trade_doc: {
          charging_enabled: true,
          coins_per_doc: 50,
          page_limit: 15,
          extra_page_coins: 2,
          free_trial_docs: 5,
        },
      });
      expect(clamped.doc_ai.charging_enabled).toBe(false);
      expect(clamped.doc_ai.included_per_month).toBe(300);
      expect(clamped.doc_ai.coins_per_extra).toBe(1);

      expect(clamped.trade_doc.charging_enabled).toBe(true);
      expect(clamped.trade_doc.coins_per_doc).toBe(50);
      expect(clamped.trade_doc.page_limit).toBe(15);
    });
  });

  describe('validateUsagePricingPayload', () => {
    it('빈 페이로드 또는 객체 아님 -> 실패', () => {
      expect(validateUsagePricingPayload(null).valid).toBe(false);
      expect(validateUsagePricingPayload({}).valid).toBe(false);
    });

    it('알 수 없는 기능 키 -> 실패', () => {
      const res = validateUsagePricingPayload({ invalid_feature: {} });
      expect(res.valid).toBe(false);
      expect(res.errors[0]).toContain('Unknown feature key');
    });

    it('알 수 없는 필드명 -> 실패', () => {
      const res = validateUsagePricingPayload({
        doc_ai: { unknown_field: 123 },
      });
      expect(res.valid).toBe(false);
      expect(res.errors[0]).toContain('Unknown field');
    });

    it('숫자 필드 범위 밖 -> 실패', () => {
      const res = validateUsagePricingPayload({
        doc_ai: { included_per_month: 200000 },
      });
      expect(res.valid).toBe(false);
    });

    it('charging_enabled: true인데 숫자 필드 비었거나 무효 -> 실패', () => {
      const res = validateUsagePricingPayload({
        waybill_issue: { charging_enabled: true },
      });
      expect(res.valid).toBe(false);
      expect(res.errors[0]).toContain('cannot enable charging without valid numeric field');
    });

    it('정상 페이로드 검증 통과', () => {
      const res = validateUsagePricingPayload({
        doc_ai: {
          charging_enabled: true,
          included_per_month: 500,
          coins_per_extra: 2,
        },
      });
      expect(res.valid).toBe(true);
      expect(res.validated?.doc_ai).toEqual({
        charging_enabled: true,
        included_per_month: 500,
        coins_per_extra: 2,
      });
    });
  });
});
