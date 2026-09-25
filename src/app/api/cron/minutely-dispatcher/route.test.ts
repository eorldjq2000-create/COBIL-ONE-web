import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET, POST } from './route';
import { NextResponse } from 'next/server';

const mockSweepOcrJobs = vi.fn().mockResolvedValue(NextResponse.json({ success: true }, { status: 200 }));
const mockTokenLots = vi.fn().mockResolvedValue(NextResponse.json({ success: true }, { status: 200 }));
const mockOutboxRelay = vi.fn().mockResolvedValue(NextResponse.json({ success: true }, { status: 200 }));

vi.mock('../sweep-ocr-jobs/route', () => ({
  GET: (req: any) => mockSweepOcrJobs(req),
}));

vi.mock('../token-lots/route', () => ({
  GET: (req: any) => mockTokenLots(req),
}));

vi.mock('../outbox-relay/route', () => ({
  GET: (req: any) => mockOutboxRelay(req),
}));

describe('minutely-dispatcher route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'test_cron_secret';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('시크릿이 없으면 GET 요청에 대해 401을 반환해야 한다', async () => {
    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Unauthorized');
  });

  it('시크릿이 없으면 POST 요청에 대해 401을 반환해야 한다', async () => {
    const req = new Request('http://localhost/api/cron/minutely-dispatcher', {
      method: 'POST',
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Unauthorized');
  });

  it('잘못된 시크릿이 전달되면 401을 반환해야 한다', async () => {
    const req = new Request('http://localhost/api/cron/minutely-dispatcher', {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong_secret' },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('KST 09:02 → token-lots 호출 1회', async () => {
    vi.useFakeTimers();
    // UTC 00:02 = KST 09:02
    vi.setSystemTime(new Date('2026-09-26T00:02:00.000Z'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockSweepOcrJobs).toHaveBeenCalledTimes(1);
    expect(mockTokenLots).toHaveBeenCalledTimes(1);
    expect(mockOutboxRelay).toHaveBeenCalledTimes(1);
    expect(json.results.sweepOcrJobs).toBe(200);
    expect(json.results.tokenLots).toBe(200);
    expect(json.results.outboxRelay).toBe(200);
  });

  it('KST 10:00 → token-lots 호출 0회', async () => {
    vi.useFakeTimers();
    // UTC 01:00 = KST 10:00
    vi.setSystemTime(new Date('2026-09-26T01:00:00.000Z'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockSweepOcrJobs).toHaveBeenCalledTimes(1);
    expect(mockTokenLots).toHaveBeenCalledTimes(0);
    expect(mockOutboxRelay).toHaveBeenCalledTimes(1);
    expect(json.results.sweepOcrJobs).toBe(200);
    expect(json.results.tokenLots).toBeUndefined();
    expect(json.results.outboxRelay).toBe(200);
  });

  it('올바른 시크릿으로 POST 호출 시 정상 처리', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-26T00:02:00.000Z'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher', {
      method: 'POST',
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });
});
