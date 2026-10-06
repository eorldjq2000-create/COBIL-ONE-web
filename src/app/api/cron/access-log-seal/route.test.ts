import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  sealRecent: vi.fn(),
  purgeExpired: vi.fn(),
  sendSecurityAlert: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: m.getAdminDb }));
vi.mock('@/lib/audit/accessLogSeal', () => ({ sealRecent: m.sealRecent, purgeExpired: m.purgeExpired }));
vi.mock('@/utils/alertWebhook', () => ({ sendSecurityAlert: m.sendSecurityAlert }));

import { GET } from './route';

const SECRET = 'seal-test-secret';
const req = (auth?: string) =>
  new Request('http://localhost/api/cron/access-log-seal', { headers: auth ? { authorization: auth } : {} });

describe('GET /api/cron/access-log-seal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = SECRET;
    m.getAdminDb.mockReturnValue({
      collection: () => ({
        get: async () => ({
          docs: [
            { id: 'cB', data: () => ({ status: 'DELETED' }) },
            { id: 'cA', data: () => ({ status: 'ACTIVE' }) },
            { id: 'cP', data: () => ({ status: 'PURGED' }) },
          ],
        }),
      }),
    });
    m.sealRecent.mockResolvedValue([{ day: '2026-10-05', digest: 'abc', docs: 0, events: 0, bytes: 0 }]);
    m.purgeExpired.mockResolvedValue(3);
    m.sendSecurityAlert.mockResolvedValue(undefined);
  });

  it('인증 실패·시크릿 없음은 401 이고 읽기·쓰기·삭제·웹훅 0회', async () => {
    for (const r of [req('Bearer wrong'), req()]) {
      expect((await GET(r)).status).toBe(401);
    }
    delete process.env.CRON_SECRET;
    expect((await GET(req(`Bearer ${SECRET}`))).status).toBe(401);
    expect(m.getAdminDb).not.toHaveBeenCalled();
    expect(m.sealRecent).not.toHaveBeenCalled();
    expect(m.purgeExpired).not.toHaveBeenCalled();
    expect(m.sendSecurityAlert).not.toHaveBeenCalled();
  });

  it('DELETED 회사도 봉인·삭제하고 PURGED 는 건너뛰며, 합산 해시를 웹훅으로 보낸다', async () => {
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ success: true, companies: 2, sealed: 2, purged: 6, failed: 0 });
    expect(m.sealRecent.mock.calls.map((c) => c[1])).toEqual(['cA', 'cB']);
    expect(m.sendSecurityAlert).toHaveBeenCalledTimes(1);
    expect(m.sendSecurityAlert.mock.calls[0][0]).toContain(json.digest);
  });

  it('한 회사가 실패해도 나머지를 처리하고 500 으로 알린다', async () => {
    m.sealRecent.mockRejectedValueOnce(new Error('boom')).mockResolvedValue([]);
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(m.sealRecent).toHaveBeenCalledTimes(2);
    expect((await res.json()).failed).toBe(1);
  });
});
