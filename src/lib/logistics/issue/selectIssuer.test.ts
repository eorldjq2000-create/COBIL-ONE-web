import { describe, expect, it } from 'vitest';
import { epostIssuer } from './epostIssuer';
import { goodsflowIssuer } from './goodsflowIssuer';
import { selectIssuer } from './issuer';
import { mockIssuer } from './mockIssuer';

describe('selectIssuer', () => {
  it('mode가 off이면 항상 null을 반환한다', () => {
    expect(selectIssuer('off', 'epost', { epost_service_key: 'key1' })).toBeNull();
    expect(selectIssuer('off', 'goodsflow', { goodsflow_api_key: 'key2' })).toBeNull();
  });

  it('mode가 mock이면 항상 mockIssuer를 반환한다', () => {
    expect(selectIssuer('mock', 'epost')).toBe(mockIssuer);
    expect(selectIssuer('mock', 'goodsflow')).toBe(mockIssuer);
    expect(selectIssuer('mock', 'epost', null)).toBe(mockIssuer);
  });

  it('epost 선택 시 epost_service_key가 공백 아닌 문자열일 때만 epostIssuer를 반환한다', () => {
    expect(selectIssuer('test', 'epost', { epost_service_key: 'valid-key' })).toBe(epostIssuer);
    expect(selectIssuer('live', 'epost', { epost_service_key: 'valid-key' })).toBe(epostIssuer);

    expect(selectIssuer('test', 'epost', {})).toBeNull();
    expect(selectIssuer('test', 'epost', { epost_service_key: '' })).toBeNull();
    expect(selectIssuer('test', 'epost', { epost_service_key: '   ' })).toBeNull();
    expect(selectIssuer('test', 'epost', null)).toBeNull();
  });

  it('goodsflow 선택 시 goodsflow_api_key가 공백 아닌 문자열일 때만 goodsflowIssuer를 반환한다', () => {
    expect(selectIssuer('test', 'goodsflow', { goodsflow_api_key: 'valid-key' })).toBe(goodsflowIssuer);
    expect(selectIssuer('live', 'goodsflow', { goodsflow_api_key: 'valid-key' })).toBe(goodsflowIssuer);

    expect(selectIssuer('test', 'goodsflow', {})).toBeNull();
    expect(selectIssuer('test', 'goodsflow', { goodsflow_api_key: '' })).toBeNull();
    expect(selectIssuer('test', 'goodsflow', { goodsflow_api_key: '   ' })).toBeNull();
    expect(selectIssuer('test', 'goodsflow', null)).toBeNull();
  });

  it('반환된 어댑터 객체의 ID 및 finalityMinutes를 검증한다', () => {
    const epost = selectIssuer('live', 'epost', { epost_service_key: 'key' });
    expect(epost?.id).toBe('epost');
    expect(epost?.finalityMinutes).toBe(120);

    const gf = selectIssuer('live', 'goodsflow', { goodsflow_api_key: 'key' });
    expect(gf?.id).toBe('goodsflow');
    expect(gf?.finalityMinutes).toBe(120);

    const mock = selectIssuer('mock', 'epost');
    expect(mock?.id).toBe('mock');
    expect(mock?.finalityMinutes).toBe(120);
  });
});
