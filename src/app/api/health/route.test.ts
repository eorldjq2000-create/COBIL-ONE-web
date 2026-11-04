import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAuthorizedCron } from '@/lib/cronAuth';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: vi.fn(),
}));

describe('Health Check API - /api/health', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('무인증 요청 시 정상 상태이면 { status: "ok" } 만 반환하고 내부 정보(memory, services 등)를 노출하지 않는다', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    });
    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({ limit: mockLimit }),
    });
    vi.mocked(isAuthorizedCron).mockReturnValue(false);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ status: 'ok' });
    expect(json.memory).toBeUndefined();
    expect(json.services).toBeUndefined();
    expect(json.uptime_seconds).toBeUndefined();
  });

  it('무인증 요청 시 firestore 실패하면 503과 { status: "unhealthy" } 만 반환한다', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockRejectedValue(new Error('Firestore connection timeout')),
    });
    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({ limit: mockLimit }),
    });
    vi.mocked(isAuthorizedCron).mockReturnValue(false);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json).toEqual({ status: 'unhealthy' });
    expect(json.services).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('Firestore connection timeout');
  });

  it('CRON_SECRET 인증된 요청은 200과 상세 정보(memory, services)를 반환한다', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    });
    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({ limit: mockLimit }),
    });
    vi.mocked(isAuthorizedCron).mockReturnValue(true);
    delete process.env.DATABASE_URL;

    const fakeReq = new Request('http://localhost/api/health', {
      headers: { Authorization: 'Bearer test-cron-secret' },
    });
    const res = await GET(fakeReq);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe('healthy');
    expect(json.services.firestore).toBe('ok');
    expect(json.services.postgres).toBe('not_configured');
    expect(json.memory).toBeDefined();
    expect(typeof json.memory.rss_mb).toBe('number');
  });

  it('CRON_SECRET 인증된 요청에서 DATABASE_URL 설정 시 postgres configured 반환', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    });
    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({ limit: mockLimit }),
    });
    vi.mocked(isAuthorizedCron).mockReturnValue(true);
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/mydb';

    const fakeReq = new Request('http://localhost/api/health');
    const res = await GET(fakeReq);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe('healthy');
    expect(json.services.postgres).toBe('configured');
  });

  it('CRON_SECRET 인증된 요청에서 firestore 실패 시 503과 상세 firestore down 반환', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockRejectedValue(new Error('Firestore down error')),
    });
    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({ limit: mockLimit }),
    });
    vi.mocked(isAuthorizedCron).mockReturnValue(true);

    const fakeReq = new Request('http://localhost/api/health');
    const res = await GET(fakeReq);
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.status).toBe('unhealthy');
    expect(json.services.firestore).toBe('down');
    expect(JSON.stringify(json)).not.toContain('Firestore down error');
  });
});
