import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { GET as outboxRelayGET } from '@/app/api/cron/outbox-relay/route';

const { mockGetPgPoolConnection, mockGetAdminDb, mockPoolConnect } = vi.hoisted(() => {
  const mockPoolConnect = vi.fn();
  const mockGetPgPoolConnection = vi.fn().mockReturnValue({
    connect: mockPoolConnect,
  });
  const mockGetAdminDb = vi.fn().mockReturnValue({});
  return { mockGetPgPoolConnection, mockGetAdminDb, mockPoolConnect };
});

vi.mock('@/lib/db/pgConnection', () => ({
  getPgPoolConnection: () => mockGetPgPoolConnection(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockGetAdminDb(),
  adminDb: {},
}));

describe('Cron Auth Wiring & Zero Side-Effect Guard', () => {
  const originalEnv = { ...process.env };
  const TEST_SECRET = 'valid-test-cron-secret-2026';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('Cron route wiring assertions', () => {
    const cronBaseDir = path.resolve(__dirname, '../app/api/cron');
    const entries = fs.readdirSync(cronBaseDir, { withFileTypes: true });
    const cronDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);

    it('크론 라우트 폴더는 정확히 16개여야 한다', () => {
      expect(cronDirs).toHaveLength(16);
    });

    it('daily-briefing을 제외한 모든 크론 라우트는 isAuthorizedCron을 사용하고 process.env.CRON_SECRET을 직접 쓰지 않아야 한다', () => {
      for (const dirName of cronDirs) {
        const routeFile = path.join(cronBaseDir, dirName, 'route.ts');
        expect(fs.existsSync(routeFile)).toBe(true);

        const content = fs.readFileSync(routeFile, 'utf-8');

        if (dirName === 'daily-briefing') {
          // daily-briefing은 SEC-8b 대상 제외
          continue;
        }

        // isAuthorizedCron import 여부
        expect(content, `${dirName}/route.ts must import isAuthorizedCron`).toContain('isAuthorizedCron');
        // isAuthorizedCron 호출 여부
        expect(content, `${dirName}/route.ts must call isAuthorizedCron`).toMatch(/isAuthorizedCron\s*\(/);
        // process.env.CRON_SECRET 직접 참조 금지
        expect(
          content,
          `${dirName}/route.ts must not directly reference process.env.CRON_SECRET`
        ).not.toContain('process.env.CRON_SECRET');
      }
    }, 120000);
  });

  describe('outbox-relay 부수효과 0회 검증', () => {
    it('틀린 헤더 전달 시 401을 반환하고 Postgres pool 및 Firestore 호출이 0회여야 한다', async () => {
      const req = new Request('http://localhost/api/cron/outbox-relay', {
        headers: { authorization: 'Bearer invalid_secret' },
      });

      const res = await outboxRelayGET(req as any);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toBe('Unauthorized scheduling call.');

      expect(mockGetPgPoolConnection).not.toHaveBeenCalled();
      expect(mockPoolConnect).not.toHaveBeenCalled();
      expect(mockGetAdminDb).not.toHaveBeenCalled();
    });

    it('인증 헤더 누락 시 401을 반환하고 부수효과가 0회여야 한다', async () => {
      const req = new Request('http://localhost/api/cron/outbox-relay');

      const res = await outboxRelayGET(req as any);
      expect(res.status).toBe(401);

      expect(mockGetPgPoolConnection).not.toHaveBeenCalled();
      expect(mockPoolConnect).not.toHaveBeenCalled();
      expect(mockGetAdminDb).not.toHaveBeenCalled();
    });

    it('CRON_SECRET 미설정 시 401을 반환하고 부수효과가 0회여야 한다', async () => {
      delete process.env.CRON_SECRET;
      const req = new Request('http://localhost/api/cron/outbox-relay', {
        headers: { authorization: `Bearer ${TEST_SECRET}` },
      });

      const res = await outboxRelayGET(req as any);
      expect(res.status).toBe(401);

      expect(mockGetPgPoolConnection).not.toHaveBeenCalled();
      expect(mockPoolConnect).not.toHaveBeenCalled();
      expect(mockGetAdminDb).not.toHaveBeenCalled();
    });
  });
});
