import { describe, expect, it, vi, beforeEach } from 'vitest';
import { reverseGeocodeKo, geoCache } from './reverseGeocode';
import { checkRateLimit } from '@/lib/rateLimit';

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({
    success: true,
    limit: 1,
    remaining: 0,
    reset: 0,
  }),
}));

describe('reverseGeocodeKo - 한국어 역지오코딩 유틸', () => {
  beforeEach(() => {
    geoCache.clear();
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockResolvedValue({
      success: true,
      limit: 1,
      remaining: 0,
      reset: 0,
    });
  });

  it('한국 밖 좌표(35.68, 139.69) → null 이고 fetch 0회 호출', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await reverseGeocodeKo(35.68, 139.69);

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it("정상 응답(address: { city:'서울특별시', borough:'강남구', suburb:'역삼동' }) → '서울특별시 강남구 역삼동'", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        address: {
          city: '서울특별시',
          borough: '강남구',
          suburb: '역삼동',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await reverseGeocodeKo(37.5665, 126.978);

    expect(result).toBe('서울특별시 강남구 역삼동');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fetch 가 reject → null', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network error'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await reverseGeocodeKo(37.5665, 126.978);

    expect(result).toBeNull();
  });

  it('같은 좌표 두 번 → fetch 1회', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        address: {
          city: '서울특별시',
          borough: '강남구',
          suburb: '역삼동',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await reverseGeocodeKo(37.5665, 126.978);
    const second = await reverseGeocodeKo(37.5665, 126.978);

    expect(first).toBe('서울특별시 강남구 역삼동');
    expect(second).toBe('서울특별시 강남구 역삼동');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('외부 호출 URL 의 lat/lon 이 소수 둘째 자리인지 (37.56654 → 37.57)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        address: {
          city: '서울특별시',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await reverseGeocodeKo(37.56654, 126.97801);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toContain('lat=37.57');
    expect(calledUrl).toContain('lon=126.98');
  });

  it('checkRateLimit 을 목으로 false 반환시키면 fetch 0회·null', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      success: false,
      limit: 1,
      remaining: 0,
      reset: 0,
    });

    const result = await reverseGeocodeKo(37.56654, 126.97801);

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });
});
