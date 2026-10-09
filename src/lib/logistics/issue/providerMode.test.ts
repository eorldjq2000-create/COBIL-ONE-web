import { describe, expect, it } from 'vitest';
import { providerMode } from './providerMode';

describe('providerMode (§11 시험 2)', () => {
  it('운영(production) 환경에서 키가 없으면 mock이 아니라 off를 반환한다', () => {
    const result = providerMode({
      deployEnv: 'production',
      keys: {},
    });
    expect(result).toBe('off');
  });

  it('운영(production) 환경에서 빈 공백 키만 있으면 off를 반환한다', () => {
    const result = providerMode({
      deployEnv: 'production',
      keys: { epost_service_key: '   ', goodsflow_api_key: '' },
    });
    expect(result).toBe('off');
  });

  it('프리뷰(preview) 환경에서 키가 없으면 mock을 반환한다', () => {
    const result = providerMode({
      deployEnv: 'preview',
      keys: {},
    });
    expect(result).toBe('mock');
  });

  it('개발(development) 환경에서 키가 없으면 mock을 반환한다', () => {
    const result = providerMode({
      deployEnv: 'development',
      keys: undefined,
    });
    expect(result).toBe('mock');
  });

  it('키가 있고 parcel_mode가 미설정(undefined/null)이면 test를 반환한다', () => {
    const resultEpost = providerMode({
      deployEnv: 'production',
      keys: { epost_service_key: 'valid-epost-key' },
    });
    expect(resultEpost).toBe('test');

    const resultGoodsflow = providerMode({
      deployEnv: 'production',
      keys: { goodsflow_api_key: 'valid-goodsflow-key' },
      parcel_mode: undefined,
    });
    expect(resultGoodsflow).toBe('test');
  });

  it('키가 있고 parcel_mode가 live이면 live를 반환한다', () => {
    const result = providerMode({
      deployEnv: 'production',
      keys: { epost_service_key: 'valid-epost-key' },
      parcel_mode: 'live',
    });
    expect(result).toBe('live');
  });

  it('키가 있고 parcel_mode가 test이면 test를 반환한다', () => {
    const result = providerMode({
      deployEnv: 'production',
      keys: { goodsflow_api_key: 'valid-goodsflow-key' },
      parcel_mode: 'test',
    });
    expect(result).toBe('test');
  });

  it('parcel_mode가 off로 명시되면 키 유무와 무관하게 off를 반환한다', () => {
    const result = providerMode({
      deployEnv: 'development',
      keys: { epost_service_key: 'valid-epost-key' },
      parcel_mode: 'off',
    });
    expect(result).toBe('off');
  });

  it('운영(production) 환경에서 parcel_mode가 mock으로 설정되어도 off로 강제된다', () => {
    const result = providerMode({
      deployEnv: 'production',
      keys: { epost_service_key: 'valid-key' },
      parcel_mode: 'mock',
    });
    expect(result).toBe('off');
  });
});
