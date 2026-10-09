import { describe, it, expect, vi } from 'vitest';
import { selectAdapter, manualAdapter, WaybillAdapter } from './adapter';

describe('selectAdapter provider selection', () => {
  const dummyTaekbaeAdapter: WaybillAdapter = {
    mode: 'api',
    track: vi.fn(),
  };

  it('provider 없음 (또는 taekbae) -> 기존 taekbae 어댑터 그대로 반환', () => {
    const configWithoutProvider = {
      tracking_enabled: true,
      tracking_api_key: 'taekbae-key',
    };
    const adapter1 = selectAdapter(configWithoutProvider, dummyTaekbaeAdapter);
    expect(adapter1).toBe(dummyTaekbaeAdapter);

    const configTaekbae = {
      tracking_enabled: true,
      tracking_provider: 'taekbae',
      tracking_api_key: 'taekbae-key',
    };
    const adapter2 = selectAdapter(configTaekbae, dummyTaekbaeAdapter);
    expect(adapter2).toBe(dummyTaekbaeAdapter);
  });

  it('provider sweettracker + sweettracker_api_key 존재 -> 스윗트래커 어댑터(mode api) 반환', () => {
    const configSweet = {
      tracking_enabled: true,
      tracking_provider: 'sweettracker',
      sweettracker_api_key: 'sweet-key-123',
    };
    const adapter = selectAdapter(configSweet, dummyTaekbaeAdapter);
    expect(adapter).not.toBe(manualAdapter);
    expect(adapter).not.toBe(dummyTaekbaeAdapter);
    expect(adapter.mode).toBe('api');
  });

  it('provider sweettracker + sweettracker_api_key 없음/공백 -> manualAdapter (taekbae 키가 있어도 taekbae로 떨어지지 않음)', () => {
    const configNoSweetKey = {
      tracking_enabled: true,
      tracking_provider: 'sweettracker',
      tracking_api_key: 'taekbae-key-exists',
      sweettracker_api_key: '   ',
    };
    const adapter1 = selectAdapter(configNoSweetKey, dummyTaekbaeAdapter);
    expect(adapter1).toBe(manualAdapter);

    const configMissingSweetKey = {
      tracking_enabled: true,
      tracking_provider: 'sweettracker',
      tracking_api_key: 'taekbae-key-exists',
    };
    const adapter2 = selectAdapter(configMissingSweetKey, dummyTaekbaeAdapter);
    expect(adapter2).toBe(manualAdapter);
  });

  it('tracking_enabled false -> 항상 manualAdapter 반환', () => {
    const configDisabled = {
      tracking_enabled: false,
      tracking_provider: 'sweettracker',
      sweettracker_api_key: 'sweet-key',
    };
    expect(selectAdapter(configDisabled, dummyTaekbaeAdapter)).toBe(manualAdapter);

    const configDisabledTaekbae = {
      tracking_enabled: false,
      tracking_api_key: 'taekbae-key',
    };
    expect(selectAdapter(configDisabledTaekbae, dummyTaekbaeAdapter)).toBe(manualAdapter);
  });
});
