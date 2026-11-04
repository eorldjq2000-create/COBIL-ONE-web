import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  constantTimeCompare: (a: string, b: string) => a === b,
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn().mockResolvedValue(true),
  SYSTEM_ACTOR: { uid: 'system', email: 'system@cobil' },
}));

const mockCompute = vi.fn();
const mockSave = vi.fn();
const mockGet = vi.fn();

vi.mock('@/lib/revenue/snapshot', () => ({
  getMonthlySnapshot: (ym: string) => mockGet(ym),
  computeMonthlySnapshotFromDb: (ym: string) => mockCompute(ym),
  saveMonthlySnapshot: (snap: any, force: boolean) => mockSave(snap, force),
}));

describe('Cron: /api/cron/revenue-snapshot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'test_cron_secret_1234';
  });

  it('1. CRON_SECRET 미설정 시 500 에러 반환', async () => {
    delete process.env.CRON_SECRET;
    const req = new Request('http://localhost/api/cron/revenue-snapshot');
    const res = await GET(req);
    expect(res.status).toBe(500);
  });

  it('2. Authorization 헤더 부재 시 401 반환', async () => {
    const req = new Request('http://localhost/api/cron/revenue-snapshot');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('3. 잘못된 토큰 제공 시 401 반환', async () => {
    const req = new Request('http://localhost/api/cron/revenue-snapshot', {
      headers: { authorization: 'Bearer wrong_token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('4. 정상 인증 시 당월 재계산 및 전월 확정 수행', async () => {
    mockGet.mockResolvedValue({ is_finalized: true });
    mockCompute.mockResolvedValue({
      month: '202611',
      mrr: 500000,
      net_revenue: 450000,
      is_finalized: false,
    });
    mockSave.mockResolvedValue(true);

    const req = new Request('http://localhost/api/cron/revenue-snapshot', {
      headers: { authorization: 'Bearer test_cron_secret_1234' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.currentMrr).toBe(500000);
    expect(mockSave).toHaveBeenCalled();
  });
});
