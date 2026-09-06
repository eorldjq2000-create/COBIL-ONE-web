import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from './route';
import { NextResponse } from 'next/server';

const mockSweepOcrJobs = vi.fn().mockResolvedValue(NextResponse.json({ success: true }, { status: 200 }));
const mockOutboxRelay = vi.fn().mockResolvedValue(NextResponse.json({ success: true }, { status: 200 }));

vi.mock('../sweep-ocr-jobs/route', () => ({
  GET: (req: any) => mockSweepOcrJobs(req),
}));

vi.mock('../outbox-relay/route', () => ({
  GET: (req: any) => mockOutboxRelay(req),
}));

describe('minutely-dispatcher route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'test_cron_secret';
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

  it('올바른 시크릿으로 GET/POST 호출 시 내부 작업을 실행하고 200을 반환해야 한다', async () => {
    const reqGet = new Request('http://localhost/api/cron/minutely-dispatcher', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const resGet = await GET(reqGet);
    expect(resGet.status).toBe(200);
    const jsonGet = await resGet.json();
    expect(jsonGet.success).toBe(true);
    expect(jsonGet.results.sweepOcrJobs).toBe(200);
    expect(jsonGet.results.outboxRelay).toBe(200);

    const reqPost = new Request('http://localhost/api/cron/minutely-dispatcher', {
      method: 'POST',
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const resPost = await POST(reqPost);
    expect(resPost.status).toBe(200);
    const jsonPost = await resPost.json();
    expect(jsonPost.success).toBe(true);
  });
});
