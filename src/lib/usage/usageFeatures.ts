import { toKstYearMonth } from '@/lib/kst';

export type UsageFeature =
  | 'waybill_issue'
  | 'parcel_tracking'
  | 'parcel_tracking_manual'
  | 'tax_invoice'
  | 'doc_ai'
  | 'doc_ai_convert'
  | 'trade_doc'
  | 'sms_driver';

export const USAGE_FEATURES: readonly UsageFeature[] = [
  'waybill_issue',
  'parcel_tracking',
  'parcel_tracking_manual',
  'tax_invoice',
  'doc_ai',
  'doc_ai_convert',
  'trade_doc',
  'sms_driver',
] as const;

export interface UsageFeatureMeta {
  feature: UsageFeature;
  pricingKey: string;
  nameKo: string;
  allowedExtras: readonly string[];
}

export const USAGE_FEATURE_REGISTRY: Record<UsageFeature, UsageFeatureMeta> = {
  waybill_issue: {
    feature: 'waybill_issue',
    pricingKey: 'waybill_issue',
    nameKo: '택배 운송장 발행',
    allowedExtras: ['succeeded', 'failed'],
  },
  parcel_tracking: {
    feature: 'parcel_tracking',
    pricingKey: 'parcel_tracking',
    nameKo: '택배 배송 추적',
    allowedExtras: [],
  },
  parcel_tracking_manual: {
    feature: 'parcel_tracking_manual',
    pricingKey: 'parcel_tracking',
    nameKo: '택배 수동 배송 추적',
    allowedExtras: [],
  },
  tax_invoice: {
    feature: 'tax_invoice',
    pricingKey: 'tax_invoice',
    nameKo: '전자세금계산서 발행',
    allowedExtras: ['succeeded', 'failed'],
  },
  doc_ai: {
    feature: 'doc_ai',
    pricingKey: 'doc_ai',
    nameKo: '사내 문서 AI 질문',
    allowedExtras: [],
  },
  doc_ai_convert: {
    feature: 'doc_ai_convert',
    pricingKey: 'doc_ai_convert',
    nameKo: '사내 문서 AI 변환',
    allowedExtras: [],
  },
  trade_doc: {
    feature: 'trade_doc',
    pricingKey: 'trade_doc',
    nameKo: '무역 서류 인식',
    allowedExtras: ['pages', 'retried_docs'],
  },
  sms_driver: {
    feature: 'sms_driver',
    pricingKey: 'sms_driver',
    nameKo: '배차 기사 문자',
    allowedExtras: ['failed'],
  },
};

export function pricingKeyForFeature(feature: UsageFeature): string {
  return USAGE_FEATURE_REGISTRY[feature]?.pricingKey ?? feature;
}

export function isAllowedExtra(feature: UsageFeature, extraKey: string): boolean {
  const meta = USAGE_FEATURE_REGISTRY[feature];
  return Boolean(meta?.allowedExtras.includes(extraKey));
}

const UNIT_KEY_REGEX = /^[A-Za-z0-9_.:-]{1,200}$/;

export function validateUnitKey(unitKey: string): void {
  if (!unitKey || typeof unitKey !== 'string' || !UNIT_KEY_REGEX.test(unitKey)) {
    const error = new Error(`USAGE_KEY_INVALID: ${unitKey}`);
    (error as any).code = 'USAGE_KEY_INVALID';
    throw error;
  }
}

export function usageMonthId(now?: Date): string {
  return toKstYearMonth(now).replace('-', '');
}

export function usageLogId(feature: UsageFeature, unitKey: string): string {
  validateUnitKey(unitKey);
  return `usage_${feature}_${unitKey}`;
}
