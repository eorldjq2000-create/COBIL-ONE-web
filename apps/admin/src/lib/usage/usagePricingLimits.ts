/**
 * 공용 사용량 요금 설정 한도 및 기본값 정의 (정본 §3 표 기준)
 * 고객 앱(MY-DB) USG-0의 usagePricingLimits.ts와 동일한 JSON 스냅샷 유지
 */

export const USAGE_FEATURE_KEYS = [
  'waybill_issue',
  'parcel_tracking',
  'parcel_tracking_manual',
  'tax_invoice',
  'doc_ai',
  'doc_ai_convert',
  'trade_doc',
  'sms_driver',
] as const;

export type UsageFeatureKey = (typeof USAGE_FEATURE_KEYS)[number];

export interface FieldLimit {
  min: number;
  max: number;
  integer: boolean;
}

export interface FeaturePricingLimit {
  label: string;
  unit: string;
  model: string;
  fields: Record<string, FieldLimit>;
  defaults: Record<string, number | boolean | null>;
}

export const USAGE_PRICING_LIMITS: Record<UsageFeatureKey, FeaturePricingLimit> = {
  waybill_issue: {
    label: '택배 운송장 발행',
    unit: '발행 건(박스) 1개',
    model: 'included_monthly',
    fields: {
      included_per_month: { min: 0, max: 1000000, integer: true },
      coins_per_extra: { min: 1, max: 1000, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: null, coins_per_extra: null },
  },
  parcel_tracking: {
    label: '택배 배송 추적',
    unit: '송장 1건',
    model: 'count_only',
    fields: {
      included_per_month: { min: 0, max: 1000000, integer: true },
      coins_per_extra: { min: 1, max: 1000, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: null, coins_per_extra: null },
  },
  parcel_tracking_manual: {
    label: '택배 수동 추적',
    unit: '지금 조회 1회',
    model: 'included_monthly',
    fields: {
      included_per_month: { min: 0, max: 1000000, integer: true },
      coins_per_extra: { min: 1, max: 1000, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: null, coins_per_extra: null },
  },
  tax_invoice: {
    label: '전자세금계산서',
    unit: '전송 문서 1장',
    model: 'included_monthly',
    fields: {
      included_per_month: { min: 0, max: 1000000, integer: true },
      coins_per_extra: { min: 1, max: 1000, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: null, coins_per_extra: null },
  },
  doc_ai: {
    label: '사내문서 AI 질문',
    unit: '질문 1건',
    model: 'included_monthly',
    fields: {
      included_per_month: { min: 0, max: 100000, integer: true },
      coins_per_extra: { min: 1, max: 100, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: 300, coins_per_extra: 1 },
  },
  doc_ai_convert: {
    label: '사내문서 AI 변환',
    unit: '변환 쪽수 1쪽',
    model: 'capped_consent',
    fields: {
      included_per_month: { min: 0, max: 1000000, integer: true },
      coins_per_extra: { min: 1, max: 100, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: 1000, coins_per_extra: 1 },
  },
  trade_doc: {
    label: '무역 서류 인식',
    unit: '서류 추출 1건',
    model: 'per_unit_trial',
    fields: {
      coins_per_doc: { min: 1, max: 1000, integer: true },
      page_limit: { min: 1, max: 100, integer: true },
      extra_page_coins: { min: 0, max: 100, integer: true },
      free_trial_docs: { min: 0, max: 1000, integer: true },
    },
    defaults: { charging_enabled: false, coins_per_doc: 10, page_limit: 20, extra_page_coins: 1, free_trial_docs: 10 },
  },
  sms_driver: {
    label: '배차 문자',
    unit: '문자 1통',
    model: 'included_monthly',
    fields: {
      included_per_month: { min: 0, max: 1000000, integer: true },
      coins_per_extra: { min: 1, max: 1000, integer: true },
    },
    defaults: { charging_enabled: false, included_per_month: null, coins_per_extra: null },
  },
};

export function clampUsagePricing(raw: any): Record<UsageFeatureKey, any> {
  const result = {} as Record<UsageFeatureKey, any>;
  for (const feature of USAGE_FEATURE_KEYS) {
    const spec = USAGE_PRICING_LIMITS[feature];
    const rawFeat = raw && typeof raw === 'object' ? raw[feature] : undefined;
    const clamped: Record<string, any> = { charging_enabled: rawFeat?.charging_enabled === true };
    for (const [field, limit] of Object.entries(spec.fields)) {
      const val = rawFeat?.[field];
      if (typeof val === 'number' && Number.isInteger(val) && val >= limit.min && val <= limit.max) {
        clamped[field] = val;
      } else {
        clamped[field] = spec.defaults[field];
      }
    }
    result[feature] = clamped;
  }
  return result;
}

export function validateUsagePricingPayload(body: any): { valid: boolean; errors: string[]; validated?: Record<string, any> } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, errors: ['Body must be a valid JSON object'] };
  }
  const keys = Object.keys(body);
  if (keys.length === 0) return { valid: false, errors: ['Empty payload'] };

  const errors: string[] = [];
  const validated: Record<string, any> = {};

  for (const key of keys) {
    if (!USAGE_FEATURE_KEYS.includes(key as UsageFeatureKey)) {
      errors.push(`Unknown feature key: ${key}`);
      continue;
    }
    const feature = key as UsageFeatureKey;
    const spec = USAGE_PRICING_LIMITS[feature];
    const featVal = body[feature];
    if (!featVal || typeof featVal !== 'object' || Array.isArray(featVal)) {
      errors.push(`Invalid payload for feature: ${feature}`);
      continue;
    }

    const allowed = new Set(['charging_enabled', ...Object.keys(spec.fields)]);
    for (const f of Object.keys(featVal)) {
      if (!allowed.has(f)) errors.push(`Unknown field '${f}' in feature '${feature}'`);
    }

    const featValidated: Record<string, any> = {};
    if ('charging_enabled' in featVal) {
      if (typeof featVal.charging_enabled !== 'boolean') {
        errors.push(`charging_enabled in '${feature}' must be a boolean`);
      } else {
        featValidated.charging_enabled = featVal.charging_enabled;
      }
    }

    for (const [field, limit] of Object.entries(spec.fields)) {
      if (field in featVal) {
        const v = featVal[field];
        if (typeof v !== 'number' || !Number.isInteger(v) || v < limit.min || v > limit.max) {
          errors.push(`Field '${field}' in '${feature}' must be an integer between ${limit.min} and ${limit.max}`);
        } else {
          featValidated[field] = v;
        }
      }
    }

    const isEnabled = featValidated.charging_enabled ?? featVal.charging_enabled;
    if (isEnabled === true) {
      for (const [field, limit] of Object.entries(spec.fields)) {
        const v = featValidated[field];
        if (typeof v !== 'number' || !Number.isInteger(v) || v < limit.min || v > limit.max) {
          errors.push(`Feature '${feature}' cannot enable charging without valid numeric field '${field}'`);
        }
      }
    }
    validated[feature] = featValidated;
  }

  if (errors.length > 0) return { valid: false, errors };
  return { valid: true, errors: [], validated };
}
