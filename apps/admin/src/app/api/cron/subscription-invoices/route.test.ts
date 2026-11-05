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
    process.env = {
      ...originalEnv,
      CRON_SECRET: 'test_cron_secret_12345',
      SUBSCRIPTION_INVOICE_START_AT: '2020-01-01T00:00:00.000Z',
    };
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
      { id: 'pay_success_1', data: () => ({ status: 'success', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_paid_upper', data: () => ({ status: 'PAID', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_paid_lower', data: () => ({ status: 'paid', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_refunded', data: () => ({ status: 'refunded', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_refund_state', data: () => ({ status: 'success', company_code: 'COMP_1', refund_state: 'COMPLETED', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_already_issued', data: () => ({ status: 'success', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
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
                  startAfter: () => ({ get: async () => ({ empty: true, docs: [] }) }),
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

  it('커서(startAfter) 페이지네이션 및 실행당 50건 상한 제한', async () => {
    // 총 60건 생성
    const totalDocs = Array.from({ length: 60 }, (_, i) => ({
      id: `pay_${i + 1}`,
      data: () => ({ status: 'success', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }),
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
    expect(json.processed).toBe(50);
  });

  it('company_code 없는 결제는 건너뛰고 응답에 skipped_no_company 건수를 남긴다', async () => {
    const mockPayments = [
      { id: 'pay_with_cc', data: () => ({ status: 'success', company_code: 'COMP_A', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_without_cc', data: () => ({ status: 'success', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
    ];

    const mockDb = {
      collection(col: string) {
        if (col === 'payments') {
          return {
            where: () => ({
              limit: () => ({
                startAfter: () => ({ get: async () => ({ empty: true, docs: [] }) }),
                get: async () => ({
                  empty: false,
                  docs: mockPayments,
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
    const json = await res.json();
    expect(json.skipped_no_company).toBe(1);
    expect(json.processed).toBe(1);
    expect(json.issued).toBe(1);
  });

  it('발행 중 특정 건에서 throw 발생해도 크론이 500으로 죽지 않고 다음 건을 진행한다', async () => {
    const mockPayments = [
      { id: 'pay_err', data: () => ({ status: 'success', company_code: 'COMP_A', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      { id: 'pay_ok', data: () => ({ status: 'success', company_code: 'COMP_B', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
    ];

    const mockDb = {
      collection(col: string) {
        if (col === 'payments') {
          return {
            where: () => ({
              limit: () => ({
                startAfter: () => ({ get: async () => ({ empty: true, docs: [] }) }),
                get: async () => ({
                  empty: false,
                  docs: mockPayments,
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

    mockIssueSubscriptionInvoice
      .mockRejectedValueOnce(new Error('Firestore throw undefined'))
      .mockResolvedValueOnce({ ok: true, status: 'ISSUED' });

    const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
      headers: { authorization: 'Bearer test_cron_secret_12345' },
    });

    const res = await handleCron(req, { db: mockDb });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.failed).toBe(1);
    expect(json.issued).toBe(1);
  });

  describe('AUDFIXB 3: 과거 결제 일괄 발행 방지 및 크론 안전장치', () => {
    it('SUBSCRIPTION_INVOICE_START_AT 환경변수가 없으면 0건 처리하고 사유를 반환한다', async () => {
      delete process.env.SUBSCRIPTION_INVOICE_START_AT;
      const mockPayments = [
        { id: 'pay_old_1', data: () => ({ status: 'success', company_code: 'COMP_A', amount: 55000, paid_at: '2026-10-15T00:00:00.000Z' }) },
      ];

      const mockDb = {
        collection: (col: string) => ({
          where: () => ({ limit: () => ({ get: async () => ({ empty: false, docs: mockPayments }) }) }),
          doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }),
        }),
      };

      const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
        headers: { authorization: 'Bearer test_cron_secret_12345' },
      });

      const res = await handleCron(req, { db: mockDb });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.processed).toBe(0);
      expect(json.message).toContain('SUBSCRIPTION_INVOICE_START_AT');
    });

    it('SUBSCRIPTION_INVOICE_START_AT 이후 결제만 처리하고 이전 결제는 건너뛴다', async () => {
      process.env.SUBSCRIPTION_INVOICE_START_AT = '2026-11-01T00:00:00.000Z';
      const mockPayments = [
        { id: 'pay_before', data: () => ({ status: 'success', company_code: 'COMP_A', amount: 55000, paid_at: '2026-10-31T23:59:59.000Z' }) },
        { id: 'pay_after', data: () => ({ status: 'success', company_code: 'COMP_B', amount: 55000, paid_at: '2026-11-01T12:00:00.000Z' }) },
      ];

      const mockDb = {
        collection: (col: string) => ({
          where: () => ({ limit: () => ({ get: async () => ({ empty: false, docs: mockPayments }) }) }),
          doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }),
        }),
      };

      mockIssueSubscriptionInvoice.mockResolvedValue({ ok: true, status: 'ISSUED' });

      const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
        headers: { authorization: 'Bearer test_cron_secret_12345' },
      });

      const res = await handleCron(req, { db: mockDb });
      const json = await res.json();
      expect(json.processed).toBe(1);
      expect(json.issued).toBe(1);
    });

    it('FAILED 상태이고 issue_attempt >= 3 이면 자동 재시도에서 제외한다', async () => {
      process.env.SUBSCRIPTION_INVOICE_START_AT = '2026-11-01T00:00:00.000Z';
      const mockPayments = [
        { id: 'pay_failed_max', data: () => ({ status: 'success', company_code: 'COMP_A', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }) },
      ];

      const mockDb = {
        collection: (col: string) => ({
          where: () => ({ limit: () => ({ get: async () => ({ empty: false, docs: mockPayments }) }) }),
          doc: (id: string) => ({
            get: async () => ({
              exists: true,
              data: () => ({ status: 'FAILED', issue_attempt: 3 }),
            }),
          }),
        }),
      };

      const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
        headers: { authorization: 'Bearer test_cron_secret_12345' },
      });

      const res = await handleCron(req, { db: mockDb });
      const json = await res.json();
      expect(json.processed).toBe(0);
      expect(mockIssueSubscriptionInvoice).not.toHaveBeenCalled();
    });

    it('1회 실행당 처리 건수 상한 50건을 준수한다', async () => {
      process.env.SUBSCRIPTION_INVOICE_START_AT = '2026-11-01T00:00:00.000Z';
      const totalDocs = Array.from({ length: 60 }, (_, i) => ({
        id: `pay_limit_${i + 1}`,
        data: () => ({ status: 'success', company_code: 'COMP_1', amount: 55000, paid_at: '2026-11-02T00:00:00.000Z' }),
      }));

      const mockDb = {
        collection: (col: string) => ({
          where: () => ({
            limit: (limitNum: number) => ({
              get: async () => ({ empty: false, docs: totalDocs.slice(0, limitNum) }),
              startAfter: (lastDoc: any) => {
                const lastIdx = totalDocs.findIndex((d) => d.id === lastDoc.id);
                return {
                  get: async () => ({
                    empty: lastIdx >= totalDocs.length - 1,
                    docs: totalDocs.slice(lastIdx + 1, lastIdx + 1 + limitNum),
                  }),
                };
              },
            }),
          }),
          doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }),
        }),
      };

      mockIssueSubscriptionInvoice.mockResolvedValue({ ok: true, status: 'ISSUED' });

      const req = new Request('https://admin.cobil.kr/api/cron/subscription-invoices', {
        headers: { authorization: 'Bearer test_cron_secret_12345' },
      });

      const res = await handleCron(req, { db: mockDb });
      const json = await res.json();
      expect(json.processed).toBe(50);
    });
  });
});
