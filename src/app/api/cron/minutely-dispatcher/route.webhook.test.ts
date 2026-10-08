import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';

const {
  mockRunWebhookMaintenance,
  mockSweepOcrJobs,
  mockOutboxRelay,
  mockCompanyPurge,
  mockAccessLogSeal,
} = vi.hoisted(() => ({
  mockRunWebhookMaintenance: vi.fn(),
  mockSweepOcrJobs: vi.fn(),
  mockOutboxRelay: vi.fn(),
  mockCompanyPurge: vi.fn(),
  mockAccessLogSeal: vi.fn(),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: vi.fn().mockReturnValue(true),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn().mockReturnValue({
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
      }),
    }),
  }),
}));

vi.mock('../access-log-seal/route', () => ({ GET: mockAccessLogSeal }));
vi.mock('../sweep-ocr-jobs/route', () => ({ GET: mockSweepOcrJobs }));
vi.mock('../outbox-relay/route', () => ({ GET: mockOutboxRelay }));
vi.mock('../company-purge/route', () => ({ GET: mockCompanyPurge }));
vi.mock('../token-lots/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('@/lib/webhooks/webhookMaintenance', () => ({
  runWebhookMaintenance: mockRunWebhookMaintenance,
}));

describe('minutely-dispatcher webhookMaintenance integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccessLogSeal.mockResolvedValue({ status: 200 });
    mockSweepOcrJobs.mockResolvedValue({ status: 200 });
    mockOutboxRelay.mockResolvedValue({ status: 200 });
    mockCompanyPurge.mockResolvedValue({ status: 200 });
  });

  it('1. maintenance throw -> webhookMaintenance:500, 나머지 단계 결과는 그대로', async () => {
    mockRunWebhookMaintenance.mockRejectedValue(new Error('maintenance crash'));

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.results.accessLogSeal).toBe(200);
    expect(data.results.sweepOcrJobs).toBe(200);
    expect(data.results.outboxRelay).toBe(200);
    expect(data.results.companyPurge).toBe(200);
    expect(data.results.webhookMaintenance).toBe(500);
  });

  it('2. maintenance 성공 시 -> webhookMaintenance:200', async () => {
    mockRunWebhookMaintenance.mockResolvedValue({
      companies: 2,
      retried: 1,
      delivered: 1,
      dead: 0,
      disabled: 0,
      purged: 0,
    });

    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.results.webhookMaintenance).toBe(200);
  });
});
