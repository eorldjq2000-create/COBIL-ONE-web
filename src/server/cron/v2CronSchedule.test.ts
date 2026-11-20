import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { V2_CRON_SCHEDULE, runV2Cron } from './v2CronSchedule';

describe('v2CronSchedule', () => {
  it('일정 표의 경로 6개가 실제 v2 예약 라우트와 같다', () => {
    const allPaths = Object.values(V2_CRON_SCHEDULE).flat();
    const expected = [
      '/api/v2/cron/fx-collect',
      '/api/v2/cron/leave-accrual',
      '/api/v2/cron/module-backfill',
      '/api/v2/cron/payment-reconcile',
      '/api/v2/cron/realtime-dispatch',
      '/api/v2/cron/subscription-renewal',
      '/api/v2/cron/token-lot-expiry',
    ];

    expect(new Set(allPaths).size).toBe(allPaths.length);
    expect([...allPaths].sort()).toEqual([...expected].sort());

    for (const p of allPaths) {
      const routePath = path.join(process.cwd(), 'src/app', p, 'route.ts');
      expect(fs.existsSync(routePath)).toBe(true);
    }
  });

  it('wrangler.toml 의 crons 가 일정 표 키와 같다', () => {
    const tomlPath = path.join(process.cwd(), 'workers/cron-trigger/wrangler.toml');
    const tomlContent = fs.readFileSync(tomlPath, 'utf-8');
    const match = tomlContent.match(/crons\s*=\s*\[([^\]]*)\]/);
    expect(match).not.toBeNull();

    const extracted = match![1]
      .match(/["']([^"']+)["']/g)
      ?.map((s) => s.slice(1, -1))
      .sort();
    expect(extracted).toEqual(Object.keys(V2_CRON_SCHEDULE).sort());
  });

  it('각 경로를 POST 와 x-cron-secret 으로 부른다', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const result = await runV2Cron('*/10 * * * *', 'https://example.test', 's3cret', fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://example.test/api/v2/cron/payment-reconcile', {
      method: 'POST',
      headers: { 'x-cron-secret': 's3cret' },
    });
    expect(result).toEqual([{ path: '/api/v2/cron/payment-reconcile', status: 200 }]);
  });

  it('하나가 실패해도 나머지를 부르고 마지막에 던진다', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ status: 500 })
      .mockResolvedValue({ status: 200 });

    const promise = runV2Cron('30 2 * * *', 'https://example.test', 's3cret', fetchMock);

    await expect(promise).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(5);

    try {
      await promise;
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toContain('/api/v2/cron/fx-collect');
      expect(msg).toContain('500');
      expect(msg).not.toContain('s3cret');
    }
  });

  it('fetch 가 던져도 나머지를 부른다', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('net'))
      .mockResolvedValue({ status: 200 });

    const promise = runV2Cron('30 2 * * *', 'https://example.test', 's3cret', fetchMock);

    await expect(promise).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(5);

    try {
      await promise;
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).not.toContain('s3cret');
    }
  });

  it('모르는 cron 식이면 던지고 아무것도 부르지 않는다', async () => {
    const fetchMock = vi.fn();
    await expect(runV2Cron('0 0 * * *', 'https://example.test', 's3cret', fetchMock)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it('BASE_URL 이 https 가 아니거나 비밀이 비면 던진다', async () => {
    const fetchMock = vi.fn();

    await expect(runV2Cron('*/10 * * * *', 'http://example.test', 's3cret', fetchMock)).rejects.toThrow();
    await expect(runV2Cron('*/10 * * * *', '', 's3cret', fetchMock)).rejects.toThrow();
    await expect(runV2Cron('*/10 * * * *', 'https://example.test', '', fetchMock)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it('BASE_URL 끝의 / 를 한 번만 붙인다', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    await runV2Cron('*/10 * * * *', 'https://example.test/', 's3cret', fetchMock);

    expect(fetchMock).toHaveBeenCalledWith('https://example.test/api/v2/cron/payment-reconcile', {
      method: 'POST',
      headers: { 'x-cron-secret': 's3cret' },
    });
  });
});
