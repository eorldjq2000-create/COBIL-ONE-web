import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET, POST } from './route';
import { NextResponse } from 'next/server';

const callOrder: string[] = [];
const mockSweepOcrJobs = vi.fn().mockImplementation(async () => {
  callOrder.push('sweepOcrJobs');
  return NextResponse.json({ success: true }, { status: 200 });
});
const mockTokenLots = vi.fn().mockImplementation(async () => {
  callOrder.push('tokenLots');
  return NextResponse.json({ success: true }, { status: 200 });
});
const mockOutboxRelay = vi.fn().mockImplementation(async () => {
  callOrder.push('outboxRelay');
  return NextResponse.json({ success: true }, { status: 200 });
});

vi.mock('../sweep-ocr-jobs/route', () => ({
  GET: (req: any) => mockSweepOcrJobs(req),
}));

vi.mock('../token-lots/route', () => ({
  GET: (req: any) => mockTokenLots(req),
}));

vi.mock('../outbox-relay/route', () => ({
  GET: (req: any) => mockOutboxRelay(req),
}));
vi.mock('@/lib/webhooks/webhookMaintenance', () => ({ runWebhookMaintenance: vi.fn().mockResolvedValue({ companies: 0, retried: 0, delivered: 0, dead: 0, disabled: 0, purged: 0 }) }));

let mockRunDate: string | undefined = undefined;
let mockDbThrow = false;

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (docId: string) => ({
        get: async () => {
          if (mockDbThrow) throw new Error('Firestore connection failure');
          return {
            exists: mockRunDate !== undefined,
            data: () => ({ run_date: mockRunDate }),
          };
        },
      }),
    }),
  }),
}));

describe('minutely-dispatcher route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callOrder.length = 0;
    mockRunDate = undefined;
    mockDbThrow = false;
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

  it('10:30·run_date 어제 → 호출 1회', async () => {
    vi.useFakeTimers();
    // UTC 01:30 = KST 10:30
    vi.setSystemTime(new Date('2026-09-26T01:30:00.000Z'));
    mockRunDate = '2026-09-25'; // 어제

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
    expect(callOrder).toEqual(['sweepOcrJobs', 'outboxRelay', 'tokenLots']);
    expect(json.results.sweepOcrJobs).toBe(200);
    expect(json.results.tokenLots).toBe(200);
    expect(json.results.outboxRelay).toBe(200);
  });

  it('10:30·run_date 오늘 → 0회', async () => {
    vi.useFakeTimers();
    // UTC 01:30 = KST 10:30
    vi.setSystemTime(new Date('2026-09-26T01:30:00.000Z'));
    mockRunDate = '2026-09-26'; // 오늘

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

  it('08:59 → 0회', async () => {
    vi.useFakeTimers();
    // UTC 23:59 (전날) = KST 08:59
    vi.setSystemTime(new Date('2026-09-25T23:59:00.000Z'));
    mockRunDate = '2026-09-25'; // 어제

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

  it('run_date 읽기 실패 시 호출하지 않고 경고 로그 (0회 호출)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-26T01:30:00.000Z'));
    mockDbThrow = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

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
    expect(warnSpy).toHaveBeenCalled();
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
    expect(mockSweepOcrJobs).toHaveBeenCalledTimes(1);
    expect(mockOutboxRelay).toHaveBeenCalledTimes(1);
    expect(json.results.sweepOcrJobs).toBe(200);
    expect(json.results.outboxRelay).toBe(200);
  });
});
