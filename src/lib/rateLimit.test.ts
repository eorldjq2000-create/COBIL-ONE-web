import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkRateLimit, clearInMemoryStore } from './rateLimit';
import { Ratelimit } from '@upstash/ratelimit';

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: vi.fn(),
}));

describe('rateLimit', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    clearInMemoryStore();
    process.env = { ...originalEnv };
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.VERCEL_ENV;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('개발/테스트 환경에서 Upstash env 없으면 인메모리 스토어로 정상 폴백 동작한다', async () => {
    const res1 = await checkRateLimit('test_dev_key', 2, 60);
    expect(res1.success).toBe(true);
    expect(res1.remaining).toBe(1);

    const res2 = await checkRateLimit('test_dev_key', 2, 60);
    expect(res2.success).toBe(true);
    expect(res2.remaining).toBe(0);

    const res3 = await checkRateLimit('test_dev_key', 2, 60);
    expect(res3.success).toBe(false);
    expect(res3.remaining).toBe(0);
  });

  it('운영(VERCEL_ENV=production) 환경에서 Upstash env 없으면 경고 로그를 남기고 보수적 거부(fail-closed)한다', async () => {
    process.env.VERCEL_ENV = 'production';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const res = await checkRateLimit('test_prod_key', 5, 60);
    expect(res.success).toBe(false);
    expect(res.remaining).toBe(0);
    expect(warnSpy).toHaveBeenCalled();
    expect(warnSpy.mock.calls[0][0]).toContain('UPSTASH_REDIS_REST_*');
  });

  it('운영 환경에서 Redis 호출 중 예외 발생 시 fail-closed 로 차단한다', async () => {
    process.env.VERCEL_ENV = 'production';
    process.env.UPSTASH_REDIS_REST_URL = 'https://fake-redis.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token';

    vi.mocked(Ratelimit).mockImplementation(() => ({
      limit: vi.fn().mockRejectedValue(new Error('Redis connection error')),
    } as any));
    (Ratelimit as any).slidingWindow = vi.fn();

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await checkRateLimit('test_prod_err_key', 5, 60);
    expect(res.success).toBe(false);
    expect(res.remaining).toBe(0);
  });
});
