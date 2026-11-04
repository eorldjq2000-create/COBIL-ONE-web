export type TrackingProvider = 'taekbae' | 'sweettracker';
export type ParcelMode = 'test' | 'live';

export interface ParcelProviderFormState {
  tracking_provider: TrackingProvider;
  parcel_mode: ParcelMode;
  sweettracker_api_key: string;
  goodsflow_api_key: string;
  epost_service_key: string;
  has_sweettracker_key: boolean;
  has_goodsflow_key: boolean;
  has_epost_key: boolean;
  tracking_enabled: boolean;
}

export function parseServerConfigToForm(data?: Record<string, any> | null): ParcelProviderFormState {
  const getHasValue = (val: any): boolean => {
    if (typeof val === 'object' && val !== null) {
      return Boolean(val.hasValue);
    }
    if (typeof val === 'string') {
      return val.trim().length > 0;
    }
    return false;
  };

  return {
    tracking_provider: data?.tracking_provider === 'sweettracker' ? 'sweettracker' : 'taekbae',
    parcel_mode: data?.parcel_mode === 'live' ? 'live' : 'test',
    sweettracker_api_key: '',
    goodsflow_api_key: '',
    epost_service_key: '',
    has_sweettracker_key: getHasValue(data?.sweettracker_api_key),
    has_goodsflow_key: getHasValue(data?.goodsflow_api_key),
    has_epost_key: getHasValue(data?.epost_service_key),
    tracking_enabled: data?.tracking_enabled === true,
  };
}

export function buildSavePayload(form: ParcelProviderFormState): Record<string, any> {
  const payload: Record<string, any> = {
    docId: 'global_apis',
    tracking_provider: form.tracking_provider,
    parcel_mode: form.parcel_mode,
  };

  if (typeof form.sweettracker_api_key === 'string' && form.sweettracker_api_key.trim() !== '') {
    payload.sweettracker_api_key = form.sweettracker_api_key.trim();
  }
  if (typeof form.goodsflow_api_key === 'string' && form.goodsflow_api_key.trim() !== '') {
    payload.goodsflow_api_key = form.goodsflow_api_key.trim();
  }
  if (typeof form.epost_service_key === 'string' && form.epost_service_key.trim() !== '') {
    payload.epost_service_key = form.epost_service_key.trim();
  }

  return payload;
}

export function canSave(form: ParcelProviderFormState, isSuperAdmin: boolean): boolean {
  if (!isSuperAdmin) return false;

  const hasSweettrackerKey =
    form.has_sweettracker_key ||
    (typeof form.sweettracker_api_key === 'string' && form.sweettracker_api_key.trim().length > 0);

  if (form.tracking_provider === 'sweettracker' && !hasSweettrackerKey) {
    return false;
  }

  return true;
}

export function getFormWarnings(form: ParcelProviderFormState): string[] {
  const warnings: string[] = [];

  if (form.tracking_enabled !== true) {
    warnings.push('배송조회가 꺼져 있어 업체 설정이 쓰이지 않습니다');
  }

  const hasSweettrackerKey =
    form.has_sweettracker_key ||
    (typeof form.sweettracker_api_key === 'string' && form.sweettracker_api_key.trim().length > 0);

  if (form.tracking_provider === 'sweettracker' && !hasSweettrackerKey) {
    warnings.push('키를 먼저 넣으세요');
  }

  return warnings;
}
