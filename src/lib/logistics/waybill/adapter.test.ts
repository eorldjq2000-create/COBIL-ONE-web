import { describe, it, expect, vi } from 'vitest';
import {
  manualAdapter,
  selectAdapter,
  WaybillAdapter,
  TrackResult,
} from './adapter';
import { WaybillRecord } from './waybill';

describe('manualAdapter', () => {
  it('mode가 manual이고 항상 UNKNOWN 상태와 manual: true를 반환한다', async () => {
    expect(manualAdapter.mode).toBe('manual');

    const target: WaybillRecord = {
      carrier_code: 'CJ',
      tracking_number: '12345678',
      boxes: 1,
    };
    const res = await manualAdapter.track(target);

    expect(res.status).toBe('UNKNOWN');
    expect(res.manual).toBe(true);
    expect(res.status_text).toBe('수동 관리 모드');
  });

  it('단순 식별 객체로도 문제없이 track 호출이 가능하다', async () => {
    const res = await manualAdapter.track({
      carrier_code: 'HANJIN',
      tracking_number: '87654321',
    });
    expect(res.status).toBe('UNKNOWN');
    expect(res.manual).toBe(true);
  });
});

describe('selectAdapter', () => {
  const dummyApiAdapter: WaybillAdapter = {
    mode: 'api',
    track: vi.fn(async (): Promise<TrackResult> => ({
      status: 'IN_TRANSIT',
      status_text: '배송중',
    })),
  };

  it('설정 문서가 없거나 null/undefined인 경우 manualAdapter 반환', () => {
    expect(selectAdapter()).toBe(manualAdapter);
    expect(selectAdapter(null)).toBe(manualAdapter);
    expect(selectAdapter(undefined, dummyApiAdapter)).toBe(manualAdapter);
  });

  it('tracking_enabled가 false 또는 미설정인 경우 manualAdapter 반환', () => {
    expect(selectAdapter({ tracking_enabled: false }, dummyApiAdapter)).toBe(manualAdapter);
    expect(selectAdapter({}, dummyApiAdapter)).toBe(manualAdapter);
  });

  it('tracking_enabled가 문자열 "true"인 경우 엄격한 boolean 검증으로 manualAdapter 반환', () => {
    expect(
      selectAdapter(
        { tracking_enabled: 'true', tracking_api_key: 'test_key' },
        dummyApiAdapter
      )
    ).toBe(manualAdapter);
  });

  it('키가 비어있거나 공백만 있는 경우 manualAdapter 반환', () => {
    expect(
      selectAdapter(
        { tracking_enabled: true, tracking_api_key: '' },
        dummyApiAdapter
      )
    ).toBe(manualAdapter);

    expect(
      selectAdapter(
        { tracking_enabled: true, tracking_api_key: '   ' },
        dummyApiAdapter
      )
    ).toBe(manualAdapter);
  });

  it('apiAdapter가 전달되지 않은 경우 키가 유효해도 manualAdapter 반환', () => {
    expect(
      selectAdapter({ tracking_enabled: true, tracking_api_key: 'secret_key' })
    ).toBe(manualAdapter);
  });

  it('tracking_enabled===true, 유효한 키, apiAdapter 제공 시 apiAdapter 반환', () => {
    const selected = selectAdapter(
      { tracking_enabled: true, tracking_api_key: 'valid_key_123' },
      dummyApiAdapter
    );
    expect(selected).toBe(dummyApiAdapter);
    expect(selected.mode).toBe('api');
  });

  it('apiKey 필드로 키가 제공되는 경우에도 정상 인식', () => {
    const selected = selectAdapter(
      { tracking_enabled: true, apiKey: 'fallback_key_456' },
      dummyApiAdapter
    );
    expect(selected).toBe(dummyApiAdapter);
  });
});
