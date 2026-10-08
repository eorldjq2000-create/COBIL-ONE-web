import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET as minutelyDispatcher } from './route';

const {
  mockAccessLogSeal,
  mockSweepOcrJobs,
} = vi.hoisted(() => {
  return {
    mockAccessLogSeal: vi.fn(),
    mockSweepOcrJobs: vi.fn(),
  };
});

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('../access-log-seal/route', () => ({ GET: mockAccessLogSeal }));
vi.mock('../sweep-ocr-jobs/route', () => ({ GET: mockSweepOcrJobs }));
vi.mock('../token-lots/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../outbox-relay/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('../company-purge/route', () => ({ GET: vi.fn().mockResolvedValue({ status: 200 }) }));
vi.mock('@/lib/webhooks/webhookMaintenance', () => ({ runWebhookMaintenance: vi.fn().mockResolvedValue({ companies: 0, retried: 0, delivered: 0, dead: 0, disabled: 0, purged: 0 }) }));

vi.mock('@/lib/cronAuth', () => ({ isAuthorizedCron: vi.fn().mockReturnValue(true) }));

describe('minutely-dispatcher accessLogSeal test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('다른 작업이 throw 해도 accessLogSeal 결과가 존재 (맨 앞 호출 증명)', async () => {
    mockAccessLogSeal.mockResolvedValue({ status: 200 });
    mockSweepOcrJobs.mockRejectedValue(new Error('sweep failed'));

    const req = new Request('http://localhost');
    const res = await minutelyDispatcher(req as any);
    
    expect(mockAccessLogSeal).toHaveBeenCalled();
    const data = await res.json();
    expect(data.results.accessLogSeal).toBe(200);
  });
});
