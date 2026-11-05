import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleCron } from './route';

const originalEnv = process.env;

vi.mock('@/lib/auth/verifyAdmin', () => ({
  constantTimeCompare: vi.fn((a: string, b: string) => a === b),
  createErrorResponse: (code: string, status: number) =>
    new Response(JSON.stringify({ error: code }), { status }),
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
  SYSTEM_ACTOR: { uid: 'system', email: 'system@cobil.kr', superAdmin: true },
}));

const mockIssueSubscriptionInvoice = vi.fn();
vi.mock('@/lib/subscriptionInvoice/service', () => ({
  issueSubscriptionInvoice: (...args: any[]) => mockIssueSubscriptionInvoice(...args),
}));

describe('Cron subscription-invoices route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, CRON_SECRET: 'test_cron_secret_12345' };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('CRON_SECRET 환경변수 없으면 500 에러 반환', async () => {
    delete process.env.CRON_SECRET;
    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer test_cron_secret_12345' },
    });
    const res = await handleCron(req);
    expect(res.status).toBe(500);
  });

  it('인증 헤더 없으면 401 에러 반환', async () => {
    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices');
    const res = await handleCron(req);
    expect(res.status).toBe(401);
  });

  it('잘못된 토큰이면 401 에러 반환', async () => {
    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer wrong_token' },
    });
    const res = await handleCron(req);
    expect(res.status).toBe(401);
  });

  it('실제 저장값 status: success 및 옛 값 PAID, paid를 모두 조회하고 환불 건은 건너뜀', async () => {
    const mockPayments = [
      { id: 'pay_success_1', data: () => ({ status: 'success', amount: 55000 }) },
      { id: 'pay_paid_upper', data: () => ({ status: 'PAID', amount: 55000 }) },
      { id: 'pay_paid_lower', data: () => ({ status: 'paid', amount: 55000 }) },
      { id: 'pay_refunded', data: () => ({ status: 'refunded', amount: 55000 }) },
      { id: 'pay_refund_state', data: () => ({ status: 'success', refund_state: 'COMPLETED', amount: 55000 }) },
      { id: 'pay_already_issued', data: () => ({ status: 'success', amount: 55000 }) },
    ];

    let whereField = '';
    let whereOp = '';
    let whereVal: string[] = [];

    const mockDb = {
      collection(col: string) {
        if (col === 'payments') {
          return {
            where(f: string, op: string, val: string[]) {
              whereField = f;
              whereOp = op;
              whereVal = val;
              return {
                limit: () => ({
                  get: async () => ({
                    empty: false,
                    docs: mockPayments.filter((p) => val.includes((p.data() as any).status)),
                  }),
                }),
              };
            },
          };
        }
        if (col === 'SubscriptionInvoices') {
          return {
            doc(id: string) {
              return {
                get: async () => ({
                  exists: id === 'pay_already_issued',
                  data: () => (id === 'pay_already_issued' ? { status: 'ISSUED' } : undefined),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected collection: ${col}`);
      },
    };

    mockIssueSubscriptionInvoice.mockResolvedValue({ ok: true, status: 'ISSUED' });

    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer test_cron_secret_12345' },
    });

    const res = await handleCron(req, { db: mockDb });
    expect(res.status).toBe(200);

    // 1. where 쿼리에 success, PAID, paid가 모두 포함되어야 함
    expect(whereField).toBe('status');
    expect(whereOp).toBe('in');
    expect(whereVal).toContain('success');
    expect(whereVal).toContain('PAID');
    expect(whereVal).toContain('paid');

    const json = await res.json();
    expect(json.success).toBe(true);

    // pay_success_1, pay_paid_upper, pay_paid_lower -> 3건 처리
    // pay_refunded, pay_refund_state -> 환불로 건너뜀
    // pay_already_issued -> 이미 ISSUED로 건너뜀
    expect(json.processed).toBe(3);
    expect(json.issued).toBe(3);
  });

  it('커서(startAfter) 페이지네이션으로 50건 초과 데이터도 끝까지 처리', async () => {
    // 총 60건 생성
    const totalDocs = Array.from({ length: 60 }, (_, i) => ({
      id: `pay_${i + 1}`,
      data: () => ({ status: 'success', amount: 55000 }),
    }));

    let queryCount = 0;
    const mockDb = {
      collection(col: string) {
        if (col === 'payments') {
          return {
            where: () => ({
              limit: (limitNum: number) => ({
                get: async () => {
                  queryCount++;
                  return {
                    empty: false,
                    docs: totalDocs.slice(0, limitNum),
                  };
                },
                startAfter: (lastDoc: any) => ({
                  get: async () => {
                    queryCount++;
                    const lastId = lastDoc.id;
                    const lastIdx = totalDocs.findIndex((d) => d.id === lastId);
                    return {
                      empty: lastIdx >= totalDocs.length - 1,
                      docs: totalDocs.slice(lastIdx + 1, lastIdx + 1 + limitNum),
                    };
                  },
                }),
              }),
            }),
          };
        }
        if (col === 'SubscriptionInvoices') {
          return {
            doc: () => ({
              get: async () => ({ exists: false, data: () => undefined }),
            }),
          };
        }
        throw new Error(`Unexpected collection: ${col}`);
      },
    };

    mockIssueSubscriptionInvoice.mockResolvedValue({ ok: true, status: 'ISSUED' });

    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer test_cron_secret_12345' },
    });

    const res = await handleCron(req, { db: mockDb });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.processed).toBe(60);
    expect(queryCount).toBeGreaterThanOrEqual(2); // 50개 1페이지, 10개 2페이지
  });
});
