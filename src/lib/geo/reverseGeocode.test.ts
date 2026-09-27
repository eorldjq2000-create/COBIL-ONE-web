import { describe, expect, it, vi, beforeEach } from 'vitest';
import { reverseGeocodeKo, geoCache } from './reverseGeocode';

describe('reverseGeocodeKo - 한국어 역지오코딩 유틸', () => {
  beforeEach(() => {
    geoCache.clear();
    vi.restoreAllMocks();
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
});
