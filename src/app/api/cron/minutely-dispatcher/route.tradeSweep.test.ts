import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockIsAuthorizedCron,
  mockSweepOcrJobs,
  mockTokenLots,
  mockOutboxRelay,
  mockCompanyPurge,
  mockAccessLogSeal,
  mockLotReconcileScan,
  mockEdiSweep,
  mockTradeSweep,
  mockRunWebhookMaintenance,
  mockRelayPendingOutbox,
  mockBillingDaily,
} = vi.hoisted(() => ({
  mockIsAuthorizedCron: vi.fn(),
  mockSweepOcrJobs: vi.fn(),
  mockTokenLots: vi.fn(),
  mockOutboxRelay: vi.fn(),
  mockCompanyPurge: vi.fn(),
  mockAccessLogSeal: vi.fn(),
  mockLotReconcileScan: vi.fn(),
  mockEdiSweep: vi.fn(),
  mockTradeSweep: vi.fn(),
  mockRunWebhookMaintenance: vi.fn(),
  mockRelayPendingOutbox: vi.fn(),
  mockBillingDaily: vi.fn(),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: mockIsAuthorizedCron,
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

vi.mock('../sweep-ocr-jobs/route', () => ({ GET: mockSweepOcrJobs }));
vi.mock('../token-lots/route', () => ({ GET: mockTokenLots }));
vi.mock('../outbox-relay/route', () => ({ GET: mockOutboxRelay }));
vi.mock('../company-purge/route', () => ({ GET: mockCompanyPurge }));
vi.mock('../access-log-seal/route', () => ({ GET: mockAccessLogSeal }));
vi.mock('../lot-reconcile-scan/route', () => ({ GET: mockLotReconcileScan }));
vi.mock('../edi-sweep/route', () => ({ GET: mockEdiSweep }));
vi.mock('../trade-sweep/route', () => ({ GET: mockTradeSweep }));
vi.mock('@/lib/audit/accessOutbox', () => ({ relayPendingOutbox: mockRelayPendingOutbox }));
vi.mock('@/services/billing/billingDaily', () => ({ billingDaily: mockBillingDaily }));
vi.mock('@/lib/webhooks/webhookMaintenance', () => ({ runWebhookMaintenance: mockRunWebhookMaintenance }));

import { GET } from './route';

describe('minutely-dispatcher tradeSweep integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthorizedCron.mockReturnValue(true);
    mockSweepOcrJobs.mockResolvedValue({ status: 200 });
    mockTokenLots.mockResolvedValue({ status: 200 });
    mockOutboxRelay.mockResolvedValue({ status: 200 });
    mockCompanyPurge.mockResolvedValue({ status: 200 });
    mockAccessLogSeal.mockResolvedValue({ status: 200 });
    mockLotReconcileScan.mockResolvedValue({ status: 200 });
    mockRunWebhookMaintenance.mockResolvedValue({ ok: true });
    mockEdiSweep.mockResolvedValue({ status: 200 });
    mockTradeSweep.mockResolvedValue({ status: 200 });
  });

  it('정상: results.tradeSweep===200 및 호출 1회', async () => {
    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.results.tradeSweep).toBe(200);
    expect(mockTradeSweep).toHaveBeenCalledTimes(1);
  });

  it('mock이 {status:500} 반환 시 500 기록되고 다른 단계 정상 응답 200', async () => {
    mockTradeSweep.mockResolvedValue({ status: 500 });
    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.results.tradeSweep).toBe(500);
    expect(data.results.ediSweep).toBe(200);
    expect(data.results.sweepOcrJobs).toBe(200);
  });

  it('mock이 throw 시 500 기록되고 다른 단계 정상', async () => {
    mockTradeSweep.mockRejectedValue(new Error('trade sweep crash'));
    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.results.tradeSweep).toBe(500);
  });

  it('인증 실패 시 401 및 tradeSweep 미호출', async () => {
    mockIsAuthorizedCron.mockReturnValue(false);
    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mockTradeSweep).not.toHaveBeenCalled();
  });

  it('ediSweep가 throw해도 tradeSweep 실행', async () => {
    mockEdiSweep.mockRejectedValue(new Error('edi sweep error'));
    const req = new Request('http://localhost/api/cron/minutely-dispatcher');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.results.ediSweep).toBe(500);
    expect(data.results.tradeSweep).toBe(200);
    expect(mockTradeSweep).toHaveBeenCalledTimes(1);
  });
});
