import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { geocodeAddress } from './geocode';

describe('geocode', () => {
  const originalEnv = process.env.KAKAO_REST_API_KEY;

  beforeEach(() => {
    delete process.env.KAKAO_REST_API_KEY;
  });

  afterEach(() => {
    process.env.KAKAO_REST_API_KEY = originalEnv;
  });

  it('키가 없으면 fetch를 호출하지 않고 즉시 null을 반환한다', async () => {
    const fetchMock = vi.fn();
    const res = await geocodeAddress('서울시 강남구 테헤란로 1', { fetchImpl: fetchMock });
    expect(res).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it('주소가 비어 있으면 fetch를 호출하지 않고 즉시 null을 반환한다', async () => {
    const fetchMock = vi.fn();
    const res = await geocodeAddress('   ', { apiKey: 'test-key', fetchImpl: fetchMock });
    expect(res).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it('타임아웃이나 Abort 시 null을 반환한다', async () => {
    const fetchMock = vi.fn().mockImplementation((_url, { signal }) => {
      return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    });

    const res = await geocodeAddress('서울시 강남구 테헤란로 1', {
      apiKey: 'test-key',
      timeoutMs: 10,
      fetchImpl: fetchMock,
    });
    expect(res).toBeNull();
  });

  it('검색 결과가 0건이면 null을 반환한다', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ documents: [] }),
    });

    const res = await geocodeAddress('존재하지 않는 이상한 주소 9999', {
      apiKey: 'test-key',
      fetchImpl: fetchMock,
    });
    expect(res).toBeNull();
  });

  it('응답 파싱 실패나 HTTP 에러 시 예외를 던지지 않고 null을 반환한다', async () => {
    const fetchMock500 = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });
    const res1 = await geocodeAddress('서울시 강남구', {
      apiKey: 'test-key',
      fetchImpl: fetchMock500,
    });
    expect(res1).toBeNull();

    const fetchMockBadJson = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        throw new Error('malformed json');
      },
    });
    const res2 = await geocodeAddress('서울시 강남구', {
      apiKey: 'test-key',
      fetchImpl: fetchMockBadJson,
    });
    expect(res2).toBeNull();
  });

  it('정상 좌표 응답 시 위경도 객체를 반환한다', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        documents: [{ x: '127.027610', y: '37.497942' }],
      }),
    });

    const res = await geocodeAddress('서울시 강남구 테헤란로 1', {
      apiKey: 'test-key',
      fetchImpl: fetchMock,
    });
    expect(res).toEqual({ lat: 37.497942, lng: 127.027610 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
