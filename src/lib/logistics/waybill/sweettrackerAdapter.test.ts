import { describe, it, expect, vi } from 'vitest';
import {
  createSweettrackerAdapter,
  mapSweettrackerToTrackResult,
} from './sweettrackerAdapter';

describe('sweettrackerAdapter', () => {
  describe('mapSweettrackerToTrackResult (§11-4)', () => {
    it.each([
      [1, 'REGISTERED'],
      [2, 'IN_TRANSIT'],
      [3, 'IN_TRANSIT'],
      [4, 'IN_TRANSIT'],
      [5, 'OUT_FOR_DELIVERY'],
      [6, 'DELIVERED'],
    ])('level %i -> status %s', (level, expectedStatus) => {
      const res = mapSweettrackerToTrackResult({
        level,
        trackingDetails: [{ timeString: '2026-10-10 10:00', where: '센터', kind: '단계', level }],
      });
      expect(res.status).toBe(expectedStatus);
    });

    it('complete=true -> DELIVERED', () => {
      const res = mapSweettrackerToTrackResult({
        complete: true,
        level: 3,
        trackingDetails: [{ timeString: '2026-10-10 10:00', where: '배달지', kind: '배달완료' }],
      });
      expect(res.status).toBe('DELIVERED');
    });

    it('마지막 단계에 반송/반품 문구 포함 시 RETURNED (complete=true 및 level 6보다 우선)', () => {
      const res1 = mapSweettrackerToTrackResult({
        complete: true,
        level: 6,
        trackingDetails: [{ timeString: '2026-10-10 10:00', where: '지점', kind: '반송 접수' }],
      });
      expect(res1.status).toBe('RETURNED');

      const res2 = mapSweettrackerToTrackResult({
        trackingDetails: [{ timeString: '2026-10-10 10:00', where: '지점', kind: '고객 반품 요청' }],
      });
      expect(res2.status).toBe('RETURNED');
    });

    it('빈 배열 또는 모르는 level -> UNKNOWN', () => {
      expect(mapSweettrackerToTrackResult({ trackingDetails: [] }).status).toBe('UNKNOWN');
      expect(mapSweettrackerToTrackResult({ level: 99 }).status).toBe('UNKNOWN');
      expect(mapSweettrackerToTrackResult({ level: 0 }).status).toBe('UNKNOWN');
      expect(mapSweettrackerToTrackResult({}).status).toBe('UNKNOWN');
    });

    it('잘린/비정상 JSON -> UNKNOWN, throw 없음', () => {
      expect(() => mapSweettrackerToTrackResult(null)).not.toThrow();
      expect(mapSweettrackerToTrackResult(null).status).toBe('UNKNOWN');
      expect(() => mapSweettrackerToTrackResult(undefined)).not.toThrow();
      expect(mapSweettrackerToTrackResult(undefined).status).toBe('UNKNOWN');
      expect(() => mapSweettrackerToTrackResult('invalid string')).not.toThrow();
      expect(mapSweettrackerToTrackResult('invalid string').status).toBe('UNKNOWN');
    });
  });

  describe('createSweettrackerAdapter track() (§11-4)', () => {
    it('표에 없는 택배사 -> UNKNOWN 및 fetch 0회', async () => {
      const fetchFn = vi.fn();
      const adapter = createSweettrackerAdapter('test-key', fetchFn as any);

      const res1 = await adapter.track({ carrier_code: 'DHL', tracking_number: '12345678' });
      expect(res1.status).toBe('UNKNOWN');
      expect(fetchFn).not.toHaveBeenCalled();

      const res2 = await adapter.track({ carrier_code: 'UNKNOWN', tracking_number: '12345678' });
      expect(res2.status).toBe('UNKNOWN');
      expect(fetchFn).not.toHaveBeenCalled();
    });

    it('HTTP 500 오류 응답 -> UNKNOWN, throw 없음', async () => {
      const fetchFn = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      });
      const adapter = createSweettrackerAdapter('test-key', fetchFn as any);

      const res = await adapter.track({ carrier_code: 'CJ', tracking_number: '12345678' });
      expect(res.status).toBe('UNKNOWN');
      expect(res.status_text).toContain('500');
    });

    it('타임아웃/네트워크 오류 -> UNKNOWN, throw 없음', async () => {
      const fetchFn = vi.fn().mockRejectedValue(new Error('Network timeout'));
      const adapter = createSweettrackerAdapter('test-key', fetchFn as any);

      const res = await adapter.track({ carrier_code: 'CJ', tracking_number: '12345678' });
      expect(res.status).toBe('UNKNOWN');
      expect(res.status_text).toContain('조회 실패');
    });

    it('잘린 JSON (JSON 파싱 에러) -> UNKNOWN, throw 없음', async () => {
      const fetchFn = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError('Unexpected end of JSON')),
      });
      const adapter = createSweettrackerAdapter('test-key', fetchFn as any);

      const res = await adapter.track({ carrier_code: 'CJ', tracking_number: '12345678' });
      expect(res.status).toBe('UNKNOWN');
    });

    it('URL에 키가 쿼리로만 들어가고 로그 출력 0', async () => {
      const spyLog = vi.spyOn(console, 'log');
      const spyInfo = vi.spyOn(console, 'info');
      const spyWarn = vi.spyOn(console, 'warn');
      const spyError = vi.spyOn(console, 'error');

      const fetchFn = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          complete: true,
          trackingDetails: [{ timeString: '2026-10-10 10:00', where: '배달완료', kind: '배달' }],
        }),
      });

      const adapter = createSweettrackerAdapter('SECRET_API_KEY_123', fetchFn as any);
      const res = await adapter.track({ carrier_code: 'CJ', tracking_number: '12345678' });

      expect(res.status).toBe('DELIVERED');
      expect(fetchFn).toHaveBeenCalledTimes(1);

      const calledUrl = fetchFn.mock.calls[0][0] as string;
      expect(calledUrl).toContain('t_key=SECRET_API_KEY_123');
      expect(calledUrl).toContain('t_code=04');
      expect(calledUrl).toContain('t_invoice=12345678');

      expect(spyLog).not.toHaveBeenCalled();
      expect(spyInfo).not.toHaveBeenCalled();
      expect(spyWarn).not.toHaveBeenCalled();
      expect(spyError).not.toHaveBeenCalled();

      spyLog.mockRestore();
      spyInfo.mockRestore();
      spyWarn.mockRestore();
      spyError.mockRestore();
    });
  });
});
