import { describe, it, expect } from 'vitest';
import { resolveProviderMode, type ProviderMode, type ResolveProviderModeInput } from './providerMode';
import { providerMode } from '@/lib/logistics/issue/providerMode';

interface TableCase extends ResolveProviderModeInput {
  expected: ProviderMode;
}

const TABLE_36: TableCase[] = [
  // production + hasKey
  { deployEnv: 'production', hasKey: true, mode: undefined, expected: 'test' },
  { deployEnv: 'production', hasKey: true, mode: null, expected: 'test' },
  { deployEnv: 'production', hasKey: true, mode: 'off', expected: 'off' },
  { deployEnv: 'production', hasKey: true, mode: 'mock', expected: 'off' },
  { deployEnv: 'production', hasKey: true, mode: 'test', expected: 'test' },
  { deployEnv: 'production', hasKey: true, mode: 'live', expected: 'live' },

  // production + no key
  { deployEnv: 'production', hasKey: false, mode: undefined, expected: 'off' },
  { deployEnv: 'production', hasKey: false, mode: null, expected: 'off' },
  { deployEnv: 'production', hasKey: false, mode: 'off', expected: 'off' },
  { deployEnv: 'production', hasKey: false, mode: 'mock', expected: 'off' },
  { deployEnv: 'production', hasKey: false, mode: 'test', expected: 'off' },
  { deployEnv: 'production', hasKey: false, mode: 'live', expected: 'off' },

  // preview + hasKey (non-production live -> test safety override)
  { deployEnv: 'preview', hasKey: true, mode: undefined, expected: 'test' },
  { deployEnv: 'preview', hasKey: true, mode: null, expected: 'test' },
  { deployEnv: 'preview', hasKey: true, mode: 'off', expected: 'off' },
  { deployEnv: 'preview', hasKey: true, mode: 'mock', expected: 'mock' },
  { deployEnv: 'preview', hasKey: true, mode: 'test', expected: 'test' },
  { deployEnv: 'preview', hasKey: true, mode: 'live', expected: 'test' },

  // preview + no key
  { deployEnv: 'preview', hasKey: false, mode: undefined, expected: 'mock' },
  { deployEnv: 'preview', hasKey: false, mode: null, expected: 'mock' },
  { deployEnv: 'preview', hasKey: false, mode: 'off', expected: 'off' },
  { deployEnv: 'preview', hasKey: false, mode: 'mock', expected: 'mock' },
  { deployEnv: 'preview', hasKey: false, mode: 'test', expected: 'mock' },
  { deployEnv: 'preview', hasKey: false, mode: 'live', expected: 'mock' },

  // development + hasKey (non-production live -> test safety override)
  { deployEnv: 'development', hasKey: true, mode: undefined, expected: 'test' },
  { deployEnv: 'development', hasKey: true, mode: null, expected: 'test' },
  { deployEnv: 'development', hasKey: true, mode: 'off', expected: 'off' },
  { deployEnv: 'development', hasKey: true, mode: 'mock', expected: 'mock' },
  { deployEnv: 'development', hasKey: true, mode: 'test', expected: 'test' },
  { deployEnv: 'development', hasKey: true, mode: 'live', expected: 'test' },

  // development + no key
  { deployEnv: 'development', hasKey: false, mode: undefined, expected: 'mock' },
  { deployEnv: 'development', hasKey: false, mode: null, expected: 'mock' },
  { deployEnv: 'development', hasKey: false, mode: 'off', expected: 'off' },
  { deployEnv: 'development', hasKey: false, mode: 'mock', expected: 'mock' },
  { deployEnv: 'development', hasKey: false, mode: 'test', expected: 'mock' },
  { deployEnv: 'development', hasKey: false, mode: 'live', expected: 'mock' },
];

describe('resolveProviderMode - 36 combinations table', () => {
  it('손으로 작성된 36개 조합 표와 정확히 일치한다', () => {
    expect(TABLE_36).toHaveLength(36);
    for (const item of TABLE_36) {
      const actual = resolveProviderMode({
        deployEnv: item.deployEnv,
        hasKey: item.hasKey,
        mode: item.mode,
      });
      expect(actual).toBe(item.expected);
    }
  });

  it('운영+키 없음 환경에서는 어떤 mode든 off이며 mock이 나오지 않는다', () => {
    const modes: Array<ProviderMode | null | undefined> = [
      undefined,
      null,
      'off',
      'mock',
      'test',
      'live',
    ];
    for (const mode of modes) {
      const res = resolveProviderMode({ deployEnv: 'production', hasKey: false, mode });
      expect(res).toBe('off');
      expect(res).not.toBe('mock');
    }
  });

  it('비운영 + 키 있음 + live 설정 시 절대 live가 아니며 test로 판정된다 (클로드 결정 1)', () => {
    const previewRes = resolveProviderMode({ deployEnv: 'preview', hasKey: true, mode: 'live' });
    expect(previewRes).toBe('test');

    const devRes = resolveProviderMode({ deployEnv: 'development', hasKey: true, mode: 'live' });
    expect(devRes).toBe('test');
  });

  it('택배 판 providerMode와 기본 표가 정합하며 비운영 live만 안전하게 test로 분기된다', () => {
    for (const item of TABLE_36) {
      const actual = resolveProviderMode({
        deployEnv: item.deployEnv,
        hasKey: item.hasKey,
        mode: item.mode,
      });
      const parcelExpected = providerMode({
        deployEnv: item.deployEnv,
        keys: item.hasKey ? { epost_service_key: 'dummy' } : {},
        parcel_mode: item.mode,
      });

      if (item.deployEnv !== 'production' && item.hasKey && item.mode === 'live') {
        expect(actual).toBe('test');
        expect(parcelExpected).toBe('live');
      } else {
        expect(actual).toBe(parcelExpected);
      }
    }
  });
});
