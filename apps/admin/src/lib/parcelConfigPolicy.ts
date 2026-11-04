export const PARCEL_CONFIG_FIELDS = [
  'tracking_provider',
  'sweettracker_api_key',
  'goodsflow_api_key',
  'epost_service_key',
  'parcel_mode',
] as const;

export type ParcelConfigField = (typeof PARCEL_CONFIG_FIELDS)[number];

export const PARCEL_PUBLIC_FIELDS = [
  'tracking_provider',
  'parcel_mode',
] as const;

export const PARCEL_SECRET_FIELDS = [
  'sweettracker_api_key',
  'goodsflow_api_key',
  'epost_service_key',
] as const;

const PARCEL_FIELD_SET = new Set<string>(PARCEL_CONFIG_FIELDS);

export function touchesParcelConfig(
  payload?: Record<string, any> | null,
  clearFields?: string[] | null
): boolean {
  if (clearFields && clearFields.some((f) => PARCEL_FIELD_SET.has(f))) {
    return true;
  }
  if (payload && typeof payload === 'object') {
    return Object.keys(payload).some((k) => PARCEL_FIELD_SET.has(k));
  }
  return false;
}

export type ParcelValidationResult =
  | { ok: true; code?: undefined }
  | { ok: false; code: string };

export function validateParcelConfig(
  payload: Record<string, any>,
  current?: Record<string, any> | null,
  clearFields?: string[] | null
): ParcelValidationResult {
  if ('tracking_provider' in payload) {
    const val = payload.tracking_provider;
    if (val !== 'taekbae' && val !== 'sweettracker') {
      return { ok: false, code: 'INVALID_TRACKING_PROVIDER' };
    }
  }

  if ('parcel_mode' in payload) {
    const val = payload.parcel_mode;
    if (val !== 'test' && val !== 'live') {
      return { ok: false, code: 'INVALID_PARCEL_MODE' };
    }
  }

  for (const field of PARCEL_SECRET_FIELDS) {
    if (field in payload) {
      const val = payload[field];
      if (typeof val === 'object' && val !== null && (val as any).__masked) {
        continue;
      }
      if (typeof val !== 'string') {
        return { ok: false, code: 'INVALID_PARCEL_KEY' };
      }
      const trimmed = val.trim();
      if (trimmed !== '') {
        if (trimmed.length > 512) {
          return { ok: false, code: 'INVALID_PARCEL_KEY' };
        }
      }
    }
  }

  const effectiveProvider =
    'tracking_provider' in payload
      ? payload.tracking_provider
      : current?.tracking_provider;

  if (effectiveProvider === 'sweettracker') {
    const payloadKey =
      typeof payload.sweettracker_api_key === 'string'
        ? payload.sweettracker_api_key.trim()
        : '';
    const currentKey =
      typeof current?.sweettracker_api_key === 'string'
        ? current.sweettracker_api_key.trim()
        : '';
    const isCleared = clearFields ? clearFields.includes('sweettracker_api_key') : false;

    const hasKey =
      payloadKey.length > 0 ||
      (!isCleared &&
        currentKey.length > 0 &&
        (!('sweettracker_api_key' in payload) || payloadKey.length === 0));

    if (!hasKey) {
      return { ok: false, code: 'PARCEL_KEY_REQUIRED' };
    }
  }

  return { ok: true };
}
