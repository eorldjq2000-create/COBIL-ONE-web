import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { formatKstDate } from '@/lib/kst';

const mockDocGet = vi.fn();
const mockDocUpdate = vi.fn();

const mockDocRef = {
  get: mockDocGet,
  update: mockDocUpdate,
};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'AdminMetrics') return { doc: () => mockDocRef };
      return {};
    }),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

describe('GET /api/admin/token-liability (src/app/api/admin/token-liability/route.test.ts)', () => {
  const dummyReq = new Request('http://localhost:3000/api/admin/token-liability');
  const adminSession = { uid: 'admin_1', email: 'admin@cobil.kr', superAdmin: true };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession as any);
  });

  it('정상 범위(20억 미만) 및 최신 데이터: over=false, stale=false, 감사로그 0회', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        paid_outstanding_won: 1500000,
        paid_outstanding_tokens: 1500,
        paid_lots: 5,
        companies: 2,
        computed_at: new Date(),
        run_date: '2026-09-26',
      }),
    });

    const res = await GET(dummyReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.over).toBe(false);
    expect(body.stale).toBe(false);
    expect(body.threshold_won).toBe(2000000000);
    expect(logAuditEvent).not.toHaveBeenCalled();
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('20억 초과 시 over=true 및 당일 첫 조회 시 감사로그 1회 발생 및 alerted_on 기록', async () => {
    const todayKst = formatKstDate(new Date());
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        paid_outstanding_won: 2100000000,
        paid_outstanding_tokens: 2000000,
        paid_lots: 50,
        companies: 20,
        computed_at: new Date(),
        run_date: todayKst,
        alerted_on: null,
      }),
    });

    const res = await GET(dummyReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.over).toBe(true);
    expect(mockDocUpdate).toHaveBeenCalledWith({ alerted_on: todayKst });
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(logAuditEvent).toHaveBeenCalledWith('TOKEN_LIABILITY_THRESHOLD', adminSession, expect.objectContaining({
      paid_outstanding_won: 2100000000,
      threshold_won: 2000000000,
      alerted_on: todayKst,
    }));
  });

  it('당일 이미 감사로그가 기록된 경우(두 번째 조회): 감사로그 0회, update 0회', async () => {
    const todayKst = formatKstDate(new Date());
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        paid_outstanding_won: 2100000000,
        paid_outstanding_tokens: 2000000,
        paid_lots: 50,
        companies: 20,
        computed_at: new Date(),
        run_date: todayKst,
        alerted_on: todayKst,
      }),
    });

    const res = await GET(dummyReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.over).toBe(true);
    expect(logAuditEvent).not.toHaveBeenCalled();
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('36시간 초과 데이터: stale=true 감지', async () => {
    const oldDate = new Date(Date.now() - 40 * 60 * 60 * 1000);
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        paid_outstanding_won: 100000,
        paid_outstanding_tokens: 100,
        paid_lots: 1,
        companies: 1,
        computed_at: oldDate,
        run_date: '2026-09-24',
      }),
    });

    const res = await GET(dummyReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.stale).toBe(true);
  });

  it('스냅샷 문서가 없는 경우: empty=true 반환', async () => {
    mockDocGet.mockResolvedValue({ exists: false, data: () => ({}) });

    const res = await GET(dummyReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.empty).toBe(true);
    expect(body.over).toBe(false);
  });
});
