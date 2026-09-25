import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));

import { clearHolidayCache } from '@/lib/holidays/koreanHolidays';
import { GET } from './route';

describe('GET /api/external-apis/holidays', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    clearHolidayCache();
    process.env = { ...originalEnv };
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'DUMMY_KEY';
    delete process.env.NTS_API_KEY;
  });

  it('🔴 시험 1: env 둘 다 없으면 503 반환 및 외부 API 호출 0회', async () => {
    delete process.env.DATA_GO_KR_HOLIDAY_KEY;
    delete process.env.NTS_API_KEY;

    const req = new Request('http://localhost:3000/api/external-apis/holidays?solYear=2026&solMonth=09');
    const res = await GET(req);

    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.error).toBe('공휴일 API 키가 설정되지 않았습니다.');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('시험 2: env 있으면 정상 동작 및 공휴일 목록 반환', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'DUMMY_KEY';

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        response: {
          body: {
            items: {
              item: [
                {
                  dateName: '추석',
                  isHoliday: 'Y',
                  locdate: 20260925,
                },
              ],
            },
          },
        },
      }),
    });

    const req = new Request('http://localhost:3000/api/external-apis/holidays?solYear=2026&solMonth=09');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.holidays).toHaveLength(1);
    expect(data.holidays[0].dateName).toBe('추석');
    expect(data.holidays[0].isHoliday).toBe(true);
    expect(data.holidays[0].formattedDate).toBe('2026-09-25');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledWith(
      expect.stringContaining('serviceKey=DUMMY_KEY'),
      expect.any(Object),
      10000
    );
  });

  it('solMonth 13 → 400 및 fetch 0회', async () => {
    const req = new Request('http://localhost:3000/api/external-apis/holidays?solYear=2026&solMonth=13');
    const res = await GET(req);

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('solMonth는 1~12 사이의 숫자여야 합니다.');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('연도 오류 (abc, 1999, 20261) → 400 및 fetch 0회', async () => {
    for (const invalidYear of ['abc', '1999', '20261']) {
      const req = new Request(`http://localhost:3000/api/external-apis/holidays?solYear=${invalidYear}`);
      const res = await GET(req);

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('유효하지 않은 연도');
    }
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });
});
