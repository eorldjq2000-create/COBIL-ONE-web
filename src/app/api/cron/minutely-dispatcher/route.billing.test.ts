import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';

const mockBillingDaily = vi.fn();
vi.mock('@/services/billing/billingDaily', () => ({
  billingDaily: (...args: any[]) => mockBillingDaily(...args),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: vi.fn().mockReturnValue(true),
}));

const mockDocGet = vi.fn();
const mockDocSet = vi.fn();
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
        set: mockDocSet,
      })),
    })),
  })),
}));

vi.mock('../sweep-ocr-jobs/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../token-lots/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../outbox-relay/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../company-purge/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../access-log-seal/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) assertNoDotsOrUndefined(value);
  }
}

describe('minutely-dispatcher - billingDaily integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('KST 09시 전에는 billingDaily 호출 0회', async () => {
    // 00:00 UTC = 09:00 KST, so 23:00 UTC yesterday = 08:00 KST (< 09시)
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T23:30:00Z')); // KST 08:30 next day? wait: 23 UTC + 9 = 32 = 08:00 next day
    // Let's use 22:00 UTC = 07:00 KST (< 9시)
    vi.setSystemTime(new Date('2026-11-15T22:00:00Z'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mockBillingDaily).not.toHaveBeenCalled();
    expect(json.results?.billingDaily).toBeUndefined();
    vi.useRealTimers();
  });

  it('KST 09시 이후이고 오늘 이미 실행되었으면 billingDaily 호출 0회', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T01:00:00Z')); // 10:00 KST

    // Both token_liability and billing_daily run_date are today (2026-11-15)
    mockDocGet.mockResolvedValue({
      data: () => ({ run_date: '2026-11-15' }),
    });

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mockBillingDaily).not.toHaveBeenCalled();
    expect(json.results?.billingDaily).toBeUndefined();
    vi.useRealTimers();
  });

  it('KST 09시 이후 미실행 시 billingDaily 호출 및 run_date 기록', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T01:00:00Z')); // 10:00 KST

    mockDocGet.mockResolvedValue({
      data: () => ({ run_date: '2026-11-14' }), // yesterday
    });
    mockBillingDaily.mockResolvedValue({ success: true, processedCount: 1 });

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mockBillingDaily).toHaveBeenCalled();
    expect(json.results?.billingDaily).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ run_date: '2026-11-15' }),
      { merge: true }
    );
    vi.useRealTimers();
  });

  it('billingDaily 가 throw 해도 응답 200 유지 및 다른 작업 정상 반환', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T01:00:00Z'));

    mockDocGet.mockResolvedValue({
      data: () => ({ run_date: '2026-11-14' }),
    });
    mockBillingDaily.mockRejectedValue(new Error('Fatal daily billing crash'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.results?.billingDaily).toBe(500);
    expect(json.results?.sweepOcrJobs).toBe(200);
    assertNoDotsOrUndefined(json);
    vi.useRealTimers();
  });
});
