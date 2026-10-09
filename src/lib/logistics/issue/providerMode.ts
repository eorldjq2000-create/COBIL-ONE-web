export type ProviderMode = 'off' | 'mock' | 'test' | 'live';

export interface GlobalKeys {
  goodsflow_api_key?: string;
  epost_service_key?: string;
}

export interface ProviderModeInput {
  deployEnv: 'production' | 'preview' | 'development';
  keys?: GlobalKeys | null;
  parcel_mode?: ProviderMode | null;
}

export function providerMode(input: ProviderModeInput): ProviderMode {
  const hasKey = Boolean(
    (input.keys?.epost_service_key && input.keys.epost_service_key.trim().length > 0) ||
    (input.keys?.goodsflow_api_key && input.keys.goodsflow_api_key.trim().length > 0)
  );

  if (input.parcel_mode === 'off') {
    return 'off';
  }

  if (hasKey) {
    if (input.parcel_mode === 'live') {
      return 'live';
    }
    if (input.parcel_mode === 'test') {
      return 'test';
    }
    if (input.parcel_mode === 'mock') {
      return input.deployEnv === 'production' ? 'off' : 'mock';
    }
    // 키 있음 + parcel_mode 미설정 -> test
    return 'test';
  }

  // 키 없음
  if (input.deployEnv === 'production') {
    return 'off';
  }
  return 'mock';
}
