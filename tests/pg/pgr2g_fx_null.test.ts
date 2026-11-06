import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchKoreaEximRates } from '../../src/server/fx/koreaExim';
import { POST as postFxCollect } from '../../src/app/api/v2/cron/fx-collect/route';
import { createFakeServer, type FakeServerHandle } from './fixtures/pgr2d_fixtures';

describe('PGR2G: 환율 원천의 null 및 비배열 응답', () => {
  let fakeServer: FakeServerHandle;

  beforeAll(async () => {
    fakeServer = await createFakeServer();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (fakeServer) await fakeServer.close();
  });

  function respondWith(body: string): void {
    fakeServer.setHandler((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(body);
    });
  }

  it.each(['null', '[]'])('%s 응답은 빈 환율 목록을 반환한다', async (body) => {
    respondWith(body);
    await expect(fetchKoreaEximRates(
      { baseUrl: fakeServer.url, authKey: 'test-exim-key' },
      '2026-11-07'
    )).resolves.toEqual([]);
  });

  it.each(['{}', '"x"'])('%s 응답은 FX_SOURCE_ERROR로 거부한다', async (body) => {
    respondWith(body);
    await expect(fetchKoreaEximRates(
      { baseUrl: fakeServer.url, authKey: 'test-exim-key' },
      '2026-11-07'
    )).rejects.toThrow('FX_SOURCE_ERROR');
  });

  it.each(['null', '[]'])('%s 응답 시 cron은 200 NO_DATA를 반환한다', async (body) => {
    respondWith(body);
    vi.stubEnv('CRON_SECRET', 'test-cron-secret');
    vi.stubEnv('KOREAEXIM_API_BASE', fakeServer.url);
    vi.stubEnv('KOREAEXIM_AUTH_KEY', 'test-exim-key');

    const req = new Request('http://localhost/api/v2/cron/fx-collect?date=2026-11-07', {
      method: 'POST',
      headers: { 'x-cron-secret': 'test-cron-secret' },
    });
    const res = await postFxCollect(req);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ stored: 0, reason: 'NO_DATA' });
  });
});
