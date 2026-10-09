import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  relayPendingOutbox: vi.fn(),
  accessLogSeal: vi.fn(),
  getAdminDb: vi.fn(),
  isAuthorizedCron: vi.fn(),
}));

vi.mock('@/lib/audit/accessOutbox', () => ({
  relayPendingOutbox: mocks.relayPendingOutbox,
}));
vi.mock('../access-log-seal/route', () => ({
  GET: mocks.accessLogSeal,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: mocks.isAuthorizedCron,
}));
vi.mock('../sweep-ocr-jobs/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../token-lots/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../outbox-relay/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../company-purge/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('@/lib/webhooks/webhookMaintenance', () => ({
  runWebhookMaintenance: vi.fn().mockResolvedValue({}),
}));

import { GET } from './route';

describe('minutely-dispatcher outbox relay order (SEC-2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAuthorizedCron.mockReturnValue(true);
    mocks.accessLogSeal.mockResolvedValue({ status: 200 });
    mocks.relayPendingOutbox.mockResolvedValue(1);

    const mockCompanyDocs = [
      { id: 'c1', data: () => ({ status: 'ACTIVE' }) },
      { id: 'c2', data: () => ({ status: 'ACTIVE' }) },
    ];
    mocks.getAdminDb.mockReturnValue({
      collection: (name: string) => {
        if (name === 'Companies') {
          return { get: async () => ({ docs: mockCompanyDocs }) };
        }
        return {
          doc: () => ({ get: async () => ({ data: () => ({ run_date: 'already_ran' }) }) }),
        };
      },
    });
  });

  it('relayPendingOutbox 가 accessLogSeal 보다 먼저 호출된다', async () => {
    const callOrder: string[] = [];
    mocks.relayPendingOutbox.mockImplementation(async () => {
      callOrder.push('relay');
      return 1;
    });
    mocks.accessLogSeal.mockImplementation(async () => {
      callOrder.push('seal');
      return { status: 200 };
    });

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(callOrder).toContain('relay');
    expect(callOrder).toContain('seal');
    expect(callOrder.indexOf('relay')).toBeLessThan(callOrder.indexOf('seal'));
    expect(mocks.accessLogSeal).toHaveBeenCalledTimes(1);
  });

  it('relayPendingOutbox 가 throw 해도 accessLogSeal 은 계속 호출된다', async () => {
    mocks.relayPendingOutbox.mockRejectedValue(new Error('Relay failed'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(mocks.accessLogSeal).toHaveBeenCalledTimes(1);
    const body = await res.json();
    expect(body.results.accessLogSeal).toBe(200);
  });
});
