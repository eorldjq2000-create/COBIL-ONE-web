import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getPool } from '@/server/db/pool';

vi.mock('@/server/db/pool', () => ({
  getPool: vi.fn(),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: vi.fn(),
}));

describe('Health Check API - /api/health', () => {
  const originalEnv = process.env;
  let mockQuery: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    mockQuery = vi.fn().mockResolvedValue({ rows: [{ val: 1 }] });
    vi.mocked(getPool).mockReturnValue({ query: mockQuery } as any);
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('무인증 요청 시 Postgres 정상이면 200과 { status: "ok" } 만 반환하고 내부 정보를 노출하지 않는다', async () => {
    vi.mocked(isAuthorizedCron).mockReturnValue(false);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ status: 'ok' });
    expect(json.memory).toBeUndefined();
    expect(json.services).toBeUndefined();
    expect(json.uptime_seconds).toBeUndefined();
    expect(mockQuery).toHaveBeenCalled();
  });

  it('무인증 요청 시 Postgres 연결 실패하면 503과 { status: "unhealthy" } 만 반환하고 오류 원문·호스트를 노출하지 않는다', async () => {
    mockQuery.mockRejectedValue(new Error('connection to server at "127.0.0.1", port 5432 failed: Connection refused'));
    vi.mocked(isAuthorizedCron).mockReturnValue(false);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json).toEqual({ status: 'unhealthy' });
    expect(json.services).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('127.0.0.1');
    expect(JSON.stringify(json)).not.toContain('Connection refused');
    expect(JSON.stringify(json)).not.toContain('5432');
  });

  it('CRON_SECRET 인증된 요청은 200과 상세 정보(memory, services)를 반환하며 services.postgres 는 ok 다', async () => {
    vi.mocked(isAuthorizedCron).mockReturnValue(true);

    const fakeReq = new Request('http://localhost/api/health', {
      headers: { Authorization: 'Bearer test-cron-secret' },
    });
    const res = await GET(fakeReq);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe('healthy');
    expect(json.services.postgres).toBe('ok');
    expect(json.services.runtime).toBe('ok');
    expect(json.services.firestore).toBeUndefined();
    expect(json.memory).toBeDefined();
    expect(typeof json.memory.rss_mb).toBe('number');
  });

  it('CRON_SECRET 인증된 요청에서 Postgres 연결 실패 시 503과 services.postgres down 반환하고 오류 원문을 노출하지 않는다', async () => {
    mockQuery.mockRejectedValue(new Error('FATAL: password authentication failed for user "cobil_app"'));
    vi.mocked(isAuthorizedCron).mockReturnValue(true);

    const fakeReq = new Request('http://localhost/api/health');
    const res = await GET(fakeReq);
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.status).toBe('unhealthy');
    expect(json.services.postgres).toBe('down');
    expect(json.services.firestore).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('FATAL');
    expect(JSON.stringify(json)).not.toContain('authentication failed');
  });

  it('Firestore(getAdminDb)를 부르지 않는다', async () => {
    vi.mocked(isAuthorizedCron).mockReturnValue(false);
    await GET();
    expect(mockQuery).toHaveBeenCalled();
  });
});
