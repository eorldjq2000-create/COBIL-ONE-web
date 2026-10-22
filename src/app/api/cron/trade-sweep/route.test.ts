import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockIsAuthorizedCron,
  mockSweepStuckExtractions,
  mockSweepExpiredTradeIdempotency,
  mockGetAdminDb,
} = vi.hoisted(() => ({
  mockIsAuthorizedCron: vi.fn(),
  mockSweepStuckExtractions: vi.fn(),
  mockSweepExpiredTradeIdempotency: vi.fn(),
  mockGetAdminDb: vi.fn(),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: mockIsAuthorizedCron,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mockGetAdminDb,
}));

vi.mock('@/services/trade/tradeSweepRun', () => ({
  SWEEP_BUDGET_MS: 40_000,
  sweepStuckExtractions: mockSweepStuckExtractions,
}));

vi.mock('@/services/trade/tradeIdemSweep', () => ({
  sweepExpiredTradeIdempotency: mockSweepExpiredTradeIdempotency,
}));

import { GET, POST } from './route';

describe('trade-sweep cron route', () => {
  const fakeDb = { name: 'mock-admin-db' };

  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthorizedCron.mockReturnValue(true);
    mockGetAdminDb.mockReturnValue(fakeDb);
    mockSweepStuckExtractions.mockResolvedValue({
      processed: 1, refunded: 1, already_refunded: 0, no_charge: 0, skipped: 0, skipped_invalid_key: 0, failed: 0, remaining: false,
    });
    mockSweepExpiredTradeIdempotency.mockResolvedValue({ deleted: 2, remaining: false });
  });

  it('인증 실패 시 401 및 DB/서비스 미호출 (GET/POST)', async () => {
    mockIsAuthorizedCron.mockReturnValue(false);
    const req1 = new Request('http://localhost/api/cron/trade-sweep');
    const res1 = await GET(req1);
    expect(res1.status).toBe(401);
    expect(await res1.json()).toEqual({ error: 'Unauthorized' });

    const req2 = new Request('http://localhost/api/cron/trade-sweep', { method: 'POST' });
    const res2 = await POST(req2);
    expect(res2.status).toBe(401);

    expect(mockGetAdminDb).not.toHaveBeenCalled();
    expect(mockSweepStuckExtractions).not.toHaveBeenCalled();
    expect(mockSweepExpiredTradeIdempotency).not.toHaveBeenCalled();
  });

  it('정상 실행: 200 및 steps 2개 반환', async () => {
    const req = new Request('http://localhost/api/cron/trade-sweep');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.steps).toHaveLength(2);
    expect(json.steps[0].ok).toBe(true);
    expect(json.steps[1].ok).toBe(true);
    expect(JSON.stringify(json)).not.toContain('charge_key');
  });

  it('환불 단계 reject(FAILED_PRECONDITION): 500 및 TRADE_SWEEP_FAILED, 민감정보 미노출, idem은 실행', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSweepStuckExtractions.mockRejectedValue(
      new Error('9 FAILED_PRECONDITION: The query requires an index on Companies/xyz/TradeDocuments')
    );

    const req = new Request('http://localhost/api/cron/trade-sweep');
    const res = await GET(req);
    expect(res.status).toBe(500);

    const json = await res.json();
    expect(json.error).toBe('TRADE_SWEEP_FAILED');
    expect(json.steps[0].ok).toBe(false);
    expect(json.steps[0].code).toBe('STEP_FAILED');
    expect(mockSweepExpiredTradeIdempotency).toHaveBeenCalled();

    const rawStr = JSON.stringify(json);
    expect(rawStr).not.toContain('FAILED_PRECONDITION');
    expect(rawStr).not.toContain('index');
    expect(rawStr).not.toContain('Companies/');
    expect(errSpy).toHaveBeenCalledWith('[trade-sweep] step failed', 'refund');
    errSpy.mockRestore();
  });

  it('정리 단계만 reject 시: 200 반환 및 steps[1].ok:false, 환불 결과 보존', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSweepExpiredTradeIdempotency.mockRejectedValue(new Error('idem crash'));

    const req = new Request('http://localhost/api/cron/trade-sweep');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.steps[0].ok).toBe(true);
    expect(json.steps[0].refunded).toBe(1);
    expect(json.steps[1].ok).toBe(false);
    expect(json.steps[1].code).toBe('STEP_FAILED');
    expect(errSpy).toHaveBeenCalledWith('[trade-sweep] step failed', 'idem');
    errSpy.mockRestore();
  });

  it('환불 단계 failed:2 건수는 정상 200', async () => {
    mockSweepStuckExtractions.mockResolvedValue({
      processed: 1, refunded: 0, already_refunded: 0, no_charge: 0, skipped: 0, skipped_invalid_key: 0, failed: 2, remaining: false,
    });
    const req = new Request('http://localhost/api/cron/trade-sweep');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.steps[0].failed).toBe(2);
  });

  it('실제 isAuthorizedCron: CRON_SECRET 없는 환경에서 false', async () => {
    const actualCronAuth = await vi.importActual<any>('@/lib/cronAuth');
    const origSecret = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const req = new Request('http://localhost/api/cron/trade-sweep');
      expect(actualCronAuth.isAuthorizedCron(req)).toBe(false);
    } finally {
      if (origSecret !== undefined) process.env.CRON_SECRET = origSecret;
    }
  });
});
