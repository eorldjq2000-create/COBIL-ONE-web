import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { requireCronSecret } from '../../src/server/cron/requireCronSecret';
import { POST as postRealtimeDispatch } from '../../src/app/api/v2/cron/realtime-dispatch/route';
import { HttpError } from '../../src/server/http/errors';
import { createFakeServer, createTestDatabase, FakeServerHandle, PgTestContext } from './fixtures/pgr2d_fixtures';

describe('PGR2D: Cron 인증 검증', () => {
  const ORIGINAL_CRON_SECRET = process.env.CRON_SECRET;
  let ctx: PgTestContext;
  let fakeServer: FakeServerHandle;

  beforeAll(async () => {
    fakeServer = await createFakeServer();
    ctx = await createTestDatabase();
    process.env.CRON_SECRET = 'correct-cron-secret-key-12345';
    process.env.SUPABASE_URL = fakeServer.url;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-supabase-key';
  });

  afterAll(async () => {
    process.env.CRON_SECRET = ORIGINAL_CRON_SECRET;
    if (fakeServer) await fakeServer.close();
    if (ctx) await ctx.cleanup();
  });

  it('1. CRON_SECRET 환경변수 없음 -> 500 CRON_NOT_CONFIGURED', async () => {
    delete process.env.CRON_SECRET;
    const req = new Request('http://localhost/api/v2/cron/realtime-dispatch', {
      method: 'POST',
      headers: { 'x-cron-secret': 'some-secret' },
    });

    expect(() => requireCronSecret(req)).toThrowError(HttpError);
    try {
      requireCronSecret(req);
    } catch (err: any) {
      expect(err.status).toBe(500);
      expect(err.code).toBe('CRON_NOT_CONFIGURED');
    }

    const res = await postRealtimeDispatch(req);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe('CRON_NOT_CONFIGURED');
    process.env.CRON_SECRET = 'correct-cron-secret-key-12345';
  });

  it('2. x-cron-secret 헤더 없음 -> 401 UNAUTHORIZED', async () => {
    const req = new Request('http://localhost/api/v2/cron/realtime-dispatch', {
      method: 'POST',
    });

    expect(() => requireCronSecret(req)).toThrowError(HttpError);
    try {
      requireCronSecret(req);
    } catch (err: any) {
      expect(err.status).toBe(401);
      expect(err.code).toBe('UNAUTHORIZED');
    }

    const res = await postRealtimeDispatch(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('3. x-cron-secret 길이 다름 -> 401 UNAUTHORIZED', async () => {
    const req = new Request('http://localhost/api/v2/cron/realtime-dispatch', {
      method: 'POST',
      headers: { 'x-cron-secret': 'short' },
    });

    expect(() => requireCronSecret(req)).toThrowError(HttpError);
    try {
      requireCronSecret(req);
    } catch (err: any) {
      expect(err.status).toBe(401);
      expect(err.code).toBe('UNAUTHORIZED');
    }

    const res = await postRealtimeDispatch(req);
    expect(res.status).toBe(401);
  });

  it('4. x-cron-secret 길이 같으나 내용 불일치 -> 401 UNAUTHORIZED', async () => {
    const wrongSecret = 'wrong-cron-secret-key-1234567';
    expect(wrongSecret.length).toBe(process.env.CRON_SECRET!.length);

    const req = new Request('http://localhost/api/v2/cron/realtime-dispatch', {
      method: 'POST',
      headers: { 'x-cron-secret': wrongSecret },
    });

    expect(() => requireCronSecret(req)).toThrowError(HttpError);
    try {
      requireCronSecret(req);
    } catch (err: any) {
      expect(err.status).toBe(401);
      expect(err.code).toBe('UNAUTHORIZED');
    }

    const res = await postRealtimeDispatch(req);
    expect(res.status).toBe(401);
  });

  it('5. x-cron-secret 정상 일치 -> 200 통과', async () => {
    const req = new Request('http://localhost/api/v2/cron/realtime-dispatch', {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET! },
    });

    expect(() => requireCronSecret(req)).not.toThrow();

    const res = await postRealtimeDispatch(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('claimed');
    expect(body).toHaveProperty('published');
    expect(body).toHaveProperty('failed');
  });
});
