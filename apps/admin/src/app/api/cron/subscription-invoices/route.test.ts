import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleCron } from './route';

const originalEnv = process.env;

describe('Cron subscription-invoices route', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv, CRON_SECRET: 'test_cron_secret_12345' };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('CRON_SECRET 환경변수 없으면 500 에러 반환', async () => {
    delete process.env.CRON_SECRET;
    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer test_cron_secret_12345' },
    });
    const res = await handleCron(req);
    expect(res.status).toBe(500);
  });

  it('인증 헤더 없으면 401 에러 반환', async () => {
    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices');
    const res = await handleCron(req);
    expect(res.status).toBe(401);
  });

  it('잘못된 토큰이면 401 에러 반환', async () => {
    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer wrong_token' },
    });
    const res = await handleCron(req);
    expect(res.status).toBe(401);
  });
});
