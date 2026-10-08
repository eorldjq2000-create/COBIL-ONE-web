import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createTaekbaeNetAdapter,
  mapTaekbaeNetToTrackResult,
  summarizeTrackingStatus,
  apiAdapter,
} from './apiAdapter';

const mocks = vi.hoisted(() => ({
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));

describe('apiAdapter & mapTaekbaeNetToTrackResult', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('기본 apiAdapter 인스턴스가 존재하며 mode는 api이다', () => {
    expect(apiAdapter.mode).toBe('api');
  });

  describe('mapTaekbaeNetToTrackResult', () => {
    it('배송완료 (is_final + code: delivered) 매핑', () => {
      const res = mapTaekbaeNetToTrackResult({
        status: { code: 'delivered', label: '배송완료', is_final: true },
      });
      expect(res.status).toBe('DELIVERED');
      expect(res.status_text).toBe('배송완료');
      expect(res.checked_at).toBeDefined();
    });

    it('배송출발 (code: out_for_delivery) 매핑', () => {
      const res = mapTaekbaeNetToTrackResult({
        status: { code: 'out_for_delivery', label: '배송출발' },
      });
      expect(res.status).toBe('OUT_FOR_DELIVERY');
    });

    it('이동중 (code: in_transit 또는 events 존재) 매핑', () => {
      const res = mapTaekbaeNetToTrackResult({
        status: { code: 'in_transit', label: '간선상차' },
        events: [{ status_text: '옥천HUB 이동' }],
      });
      expect(res.status).toBe('IN_TRANSIT');
    });

    it('접수/등록 (code: at_pickup 또는 registered) 매핑', () => {
      const res = mapTaekbaeNetToTrackResult({
        status: { code: 'at_pickup', label: '집화처리' },
      });
      expect(res.status).toBe('REGISTERED');
    });

    it('알 수 없는 상태인 경우 UNKNOWN 매핑', () => {
      const res = mapTaekbaeNetToTrackResult({
        status: { code: 'foo_bar', label: '' },
      });
      expect(res.status).toBe('UNKNOWN');
      expect(res.status_text).toBe('조회미확인');
    });
  });

  describe('summarizeTrackingStatus', () => {
    it('빈 목록은 NONE', () => {
      expect(summarizeTrackingStatus([])).toBe('NONE');
    });

    it('모두 DELIVERED면 요약은 DELIVERED', () => {
      expect(
        summarizeTrackingStatus([
          { status: 'DELIVERED' },
          { status: 'DELIVERED' },
        ])
      ).toBe('DELIVERED');
    });

    it('다박스 중 일부만 DELIVERED이면 IN_TRANSIT (가장 뒤처진 기준)', () => {
      expect(
        summarizeTrackingStatus([
          { status: 'DELIVERED' },
          { status: 'IN_TRANSIT' },
        ])
      ).toBe('IN_TRANSIT');

      expect(
        summarizeTrackingStatus([
          { status: 'DELIVERED' },
          { status: 'REGISTERED' },
        ])
      ).toBe('IN_TRANSIT');
    });

    it('모두 UNKNOWN이면 UNKNOWN', () => {
      expect(
        summarizeTrackingStatus([
          { status: 'UNKNOWN' },
          { status: 'UNKNOWN' },
        ])
      ).toBe('UNKNOWN');
    });
  });

  describe('createTaekbaeNetAdapter.track', () => {
    const adapter = createTaekbaeNetAdapter('test-secret-key-1234');

    it('정상 200 응답 시 매핑된 결과 반환 및 헤더에 키 전달 (키는 결과에 미노출)', async () => {
      mocks.fetchWithTimeout.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: { code: 'delivered', label: '배송 완료되었습니다', is_final: true },
        }),
      });

      const res = await adapter.track({
        carrier_code: 'CJ',
        tracking_number: '1234-5678-9012',
      });

      expect(res.status).toBe('DELIVERED');
      expect(res.status_text).toBe('배송 완료되었습니다');
      expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);

      const [calledUrl, calledOpts] = mocks.fetchWithTimeout.mock.calls[0];
      expect(calledUrl).toContain('123456789012');
      expect(calledUrl).toContain('carrier=cj');
      expect(calledOpts.headers.Authorization).toBe('Bearer test-secret-key-1234');
      // 응답 객체에 키가 노출되지 않음
      expect(JSON.stringify(res)).not.toContain('test-secret-key-1234');
    });

    it('운송장 번호가 8자리 미만이거나 유효하지 않으면 호출 없이 UNKNOWN 반환', async () => {
      const res = await adapter.track({
        carrier_code: 'CJ',
        tracking_number: '1234',
      });
      expect(res.status).toBe('UNKNOWN');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    });

    it('HTTP 500 오류 시 Mock 폴백 없이 UNKNOWN 상태 반환', async () => {
      mocks.fetchWithTimeout.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      const res = await adapter.track({
        carrier_code: 'HANJIN',
        tracking_number: '8765432100',
      });

      expect(res.status).toBe('UNKNOWN');
      expect(res.status_text).toContain('500');
    });

    it('타임아웃 또는 네트워크 오류 시 UNKNOWN 상태 반환', async () => {
      mocks.fetchWithTimeout.mockRejectedValueOnce(new Error('Fetch timeout'));

      const res = await adapter.track({
        carrier_code: 'LOTTE',
        tracking_number: '9988776655',
      });

      expect(res.status).toBe('UNKNOWN');
      expect(res.status_text).toContain('조회 실패');
    });

    it('JSON 파싱 오류 시 UNKNOWN 상태 반환', async () => {
      mocks.fetchWithTimeout.mockResolvedValueOnce({
        ok: true,
        json: async () => 'Not a json object',
      });

      const res = await adapter.track({
        carrier_code: 'EPOST',
        tracking_number: '1122334455',
      });

      expect(res.status).toBe('UNKNOWN');
    });
  });
});
