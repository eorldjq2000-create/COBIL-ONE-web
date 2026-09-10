import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import { kstMidnight } from '@/lib/kst';

const mockWhere = vi.fn();
const mockGet = vi.fn();
const mockCollection = vi.fn();

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: (...args: any[]) => mockCollection(...args),
  },
}));

vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: vi.fn().mockResolvedValue({ ok: true }),
}));

describe('GET /api/cron/daily-briefing', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, CRON_SECRET: 'test_cron_secret' };
    mockWhere.mockReturnValue({
      get: mockGet.mockResolvedValue({
        forEach: vi.fn(),
      }),
    });
    mockCollection.mockReturnValue({
      where: mockWhere,
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.useRealTimers();
  });

  it('시험 6: CRON_SECRET 없이 호출 시 401 반환 및 Firestore 조회 0회', async () => {
    const req = new Request('http://localhost:3000/api/cron/daily-briefing');
    const res = await GET(req);

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mockCollection).not.toHaveBeenCalled();
  });

  it('시험 7: 쿼리 경계값 검증 - where("created_at", ">=", X)의 X가 kstMidnight(1)과 일치', async () => {
    const fixedTime = new Date('2026-09-11T03:00:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(fixedTime);

    const expectedYesterday = kstMidnight(1, fixedTime);

    const req = new Request('http://localhost:3000/api/cron/daily-briefing', {
      headers: {
        authorization: 'Bearer test_cron_secret',
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(mockCollection).toHaveBeenCalledWith('AiFeedbacks');
    expect(mockWhere).toHaveBeenCalledWith('created_at', '>=', expect.any(Date));

    const actualBoundaryDate: Date = mockWhere.mock.calls[0][2];
    expect(actualBoundaryDate.getTime()).toBe(expectedYesterday.getTime());
    expect(actualBoundaryDate.toISOString()).toBe(expectedYesterday.toISOString());
    // KST 9/10 00:00 -> UTC 9/9 15:00
    expect(actualBoundaryDate.toISOString()).toBe('2026-09-09T15:00:00.000Z');
  });
});
