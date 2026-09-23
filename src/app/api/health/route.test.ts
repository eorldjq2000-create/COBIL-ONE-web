import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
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

  it('firestore 목 성공 시 200과 firestore ok를 반환한다', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    });

    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({
        limit: mockLimit,
      }),
    });

    delete process.env.DATABASE_URL;

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe('healthy');
    expect(json.services.firestore).toBe('ok');
    expect(json.services.postgres).toBe('not_configured');
    expect(json.error).toBeUndefined();
  });

  it('firestore 목 throw 시 503과 firestore down을 반환한다 (에러 원문 비노출)', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockRejectedValue(new Error('Firestore connection timeout')),
    });

    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({
        limit: mockLimit,
      }),
    });

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.status).toBe('unhealthy');
    expect(json.services.firestore).toBe('down');
    expect(json.error).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('Firestore connection timeout');
  });

  it('DATABASE_URL이 설정되어 있어도 firestore가 ok이면 200과 configured를 반환한다', async () => {
    const mockLimit = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    });

    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({
        limit: mockLimit,
      }),
    });

    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/mydb';

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe('healthy');
    expect(json.services.firestore).toBe('ok');
    expect(json.services.postgres).toBe('configured');
  });
});
