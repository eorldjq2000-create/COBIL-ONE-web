import {
  UsageFeatureKey,
  USAGE_FEATURE_KEYS,
  USAGE_PRICING_LIMITS,
} from '@/lib/usage/usagePricingLimits';

export const CONFIRMATION_MESSAGE = '이번 달부터 초과분이 코인으로 차감됩니다';

export interface FormValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateFeatureForm(
  feature: UsageFeatureKey,
  values: Record<string, any>
): FormValidationResult {
  const spec = USAGE_PRICING_LIMITS[feature];
  const errors: Record<string, string> = {};

  const isEnabled = values?.charging_enabled === true;

  for (const [field, limit] of Object.entries(spec.fields)) {
    const rawVal = values?.[field];

    if (rawVal === undefined || rawVal === null || rawVal === '') {
      if (isEnabled) {
        errors[field] = '과금을 활성화하려면 값이 필요합니다.';
      }
      continue;
    }

    const num = Number(rawVal);
    if (!Number.isInteger(num)) {
      errors[field] = '정수만 입력 가능합니다.';
    } else if (num < limit.min || num > limit.max) {
      errors[field] = `${limit.min} ~ ${limit.max} 사이의 값을 입력하세요.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function detectDirtyFeatures(
  original: Record<UsageFeatureKey, any>,
  current: Record<UsageFeatureKey, any>
): UsageFeatureKey[] {
  const dirty: UsageFeatureKey[] = [];

  for (const feature of USAGE_FEATURE_KEYS) {
    const origFeat = original?.[feature] || {};
    const currFeat = current?.[feature] || {};
    const spec = USAGE_PRICING_LIMITS[feature];

    let hasDiff = false;
    if (Boolean(origFeat.charging_enabled) !== Boolean(currFeat.charging_enabled)) {
      hasDiff = true;
    }

    for (const field of Object.keys(spec.fields)) {
      const origVal = origFeat[field] ?? null;
      const currVal = currFeat[field] === '' ? null : (currFeat[field] ?? null);
      if (origVal !== currVal) {
        hasDiff = true;
        break;
      }
    }

    if (hasDiff) {
      dirty.push(feature);
    }
  }

  return dirty;
}

export function handleToggleCharging(
  currentEnabled: boolean,
  isConfirmed: boolean
): { nextEnabled: boolean; needsConfirmation: boolean; message?: string } {
  if (!currentEnabled) {
    if (!isConfirmed) {
      return {
        nextEnabled: false,
        needsConfirmation: true,
        message: CONFIRMATION_MESSAGE,
      };
    }
    return { nextEnabled: true, needsConfirmation: false };
  }
  return { nextEnabled: false, needsConfirmation: false };
}

export function buildUpdatePayload(
  dirtyFeatures: UsageFeatureKey[],
  current: Record<UsageFeatureKey, any>
): Record<string, any> {
  const payload: Record<string, any> = {};
  for (const feat of dirtyFeatures) {
    const val = current[feat];
    const spec = USAGE_PRICING_LIMITS[feat];
    const featPayload: Record<string, any> = {
      charging_enabled: Boolean(val?.charging_enabled),
    };
    for (const field of Object.keys(spec.fields)) {
      if (val?.[field] !== undefined && val?.[field] !== null && val?.[field] !== '') {
        featPayload[field] = Number(val[field]);
      }
    }
    payload[feat] = featPayload;
  }
  return payload;
}
