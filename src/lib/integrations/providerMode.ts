export type ProviderMode = 'off' | 'mock' | 'test' | 'live';

export interface ResolveProviderModeInput {
  deployEnv: 'production' | 'preview' | 'development';
  hasKey: boolean;
  mode?: ProviderMode | null;
}

export function resolveProviderMode(input: ResolveProviderModeInput): ProviderMode {
  const { deployEnv, hasKey, mode } = input;

  if (mode === 'off') {
    return 'off';
  }

  if (hasKey) {
    if (mode === 'live') {
      return deployEnv === 'production' ? 'live' : 'test';
    }
    if (mode === 'test') {
      return 'test';
    }
    if (mode === 'mock') {
      return deployEnv === 'production' ? 'off' : 'mock';
    }
    return 'test';
  }

  if (deployEnv === 'production') {
    return 'off';
  }
  return 'mock';
}
