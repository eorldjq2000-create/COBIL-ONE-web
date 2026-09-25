import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchKoreanHolidays, clearHolidayCache, getHolidayCacheSize } from './koreanHolidays';

const mocks = vi.hoisted(() => ({
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));

describe('lib/holidays/koreanHolidays', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    clearHolidayCache();
    process.env = { ...originalEnv };
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'TEST_KEY';
  });

  it('키 없음 → success false·fetch 0', async () => {
    delete process.env.DATA_GO_KR_HOLIDAY_KEY;
    delete process.env.NTS_API_KEY;

    const res = await fetchKoreanHolidays(2026);
    expect(res.success).toBe(false);
    expect(res.holidays).toEqual([]);
    expect(res.error).toBe('공휴일 API 키가 설정되지 않았습니다.');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('같은 해 2회 → fetch 1회', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: {
          body: {
            items: {
              item: [
                { dateName: '어린이날', isHoliday: 'Y', locdate: 20260505 },
              ],
            },
          },
        },
      }),
    });

    const res1 = await fetchKoreanHolidays(2026);
    expect(res1.success).toBe(true);
    expect(res1.holidays).toHaveLength(1);
    expect(res1.holidays[0].date).toBe('2026-05-05');
    expect(res1.holidays[0].name).toBe('어린이날');
    expect(res1.holidays[0].isHoliday).toBe(true);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);

    const res2 = await fetchKoreanHolidays('2026');
    expect(res2.success).toBe(true);
    expect(res2.holidays).toHaveLength(1);
    expect(res2.holidays[0].date).toBe('2026-05-05');
    // 캐시에서 반환되므로 fetchWithTimeout 호출 횟수는 1회 유지
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  it('실패 후 재호출 → fetch 2회', async () => {
    // 1회차: 실패 (500 오류)
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('API Error'),
    });

    const res1 = await fetchKoreanHolidays(2026);
    expect(res1.success).toBe(false);
    expect(res1.holidays).toEqual([]);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);

    // 2회차: 성공
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: {
          body: {
            items: {
              item: [
                { dateName: '광복절', isHoliday: 'Y', locdate: 20260815 },
              ],
            },
          },
        },
      }),
    });

    const res2 = await fetchKoreanHolidays(2026);
    expect(res2.success).toBe(true);
    expect(res2.holidays).toHaveLength(1);
    expect(res2.holidays[0].date).toBe('2026-08-15');
    // 실패는 캐시하지 않으므로 재호출되어 총 2회 호출
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  it('연도 abc·20261·1999 → 400·fetch 0', async () => {
    for (const invalidYear of ['abc', '20261', '1999']) {
      const res = await fetchKoreanHolidays(invalidYear);
      expect(res.success).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(res.holidays).toEqual([]);
    }
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('서로 다른 연도 25개 조회 뒤 캐시 크기 ≤ 20', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: {
          body: {
            items: {
              item: [
                { dateName: '신정', isHoliday: 'Y', locdate: 20000101 },
              ],
            },
          },
        },
      }),
    });

    for (let yr = 2000; yr < 2025; yr++) {
      const res = await fetchKoreanHolidays(yr);
      expect(res.success).toBe(true);
    }
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(25);
    expect(getHolidayCacheSize()).toBeLessThanOrEqual(20);
    expect(getHolidayCacheSize()).toBe(20);
  });

  it('응답 response.header.resultCode 가 00 이 아니면 실패(캐시 안 함)', async () => {
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: { header: { resultCode: '99', resultMsg: 'SERVICE ACCESS DENIED' } },
      }),
    });

    const res1 = await fetchKoreanHolidays(2026);
    expect(res1.success).toBe(false);
    expect(res1.error).toContain('99');
    expect(res1.holidays).toEqual([]);
    expect(getHolidayCacheSize()).toBe(0);

    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: {
          header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
          body: { items: { item: [{ dateName: '어린이날', isHoliday: 'Y', locdate: 20260505 }] } },
        },
      }),
    });

    const res2 = await fetchKoreanHolidays(2026);
    expect(res2.success).toBe(true);
    expect(res2.holidays).toHaveLength(1);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  it('성공인데 해당 연도 공휴일이 0건이면 success 로 돌려주되 캐시하지 않음', async () => {
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: { header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' }, body: { items: '' } },
      }),
    });

    const res1 = await fetchKoreanHolidays(2026);
    expect(res1.success).toBe(true);
    expect(res1.holidays).toEqual([]);
    expect(getHolidayCacheSize()).toBe(0);

    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: {
          header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
          body: { items: { item: [{ dateName: '개천절', isHoliday: 'Y', locdate: 20261003 }] } },
        },
      }),
    });

    const res2 = await fetchKoreanHolidays(2026);
    expect(res2.success).toBe(true);
    expect(res2.holidays).toHaveLength(1);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(2);
  });
});
