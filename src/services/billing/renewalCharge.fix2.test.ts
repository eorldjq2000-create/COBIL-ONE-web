import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processInflightCleanup, processDueRenewal } from './renewalCharge';
import { BILLING_POLICY_DEFAULTS } from '@/lib/billing/billingPolicy';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { validateSubscriptionPayment } from '@/lib/billing/paymentValidation';

const mockPayWithBillingKey = vi.fn();
const mockGetPayment = vi.fn();

vi.mock('@/lib/billing/portoneBilling', () => ({
  payWithBillingKey: (...args: any[]) => mockPayWithBillingKey(...args),
  getPayment: (...args: any[]) => mockGetPayment(...args),
}));

vi.mock('../notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: vi.fn().mockResolvedValue(undefined) },
}));

function makeMockDb(opts: {
  mockCompUpd?: any; mockPendUpd?: any; mockRunTx?: any; billingKey?: string | null; customerId?: string;
}) {
  const { mockCompUpd = vi.fn(), mockPendUpd = vi.fn(), mockRunTx = vi.fn(), billingKey = 'bk_1', customerId = 'c_1' } = opts;
  return {
    collection: vi.fn((col) => {
      if (col === 'SystemConfig') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({}) }) }) };
      if (col === 'PendingPayments') return { doc: vi.fn().mockReturnValue({ update: mockPendUpd, _kind: 'pending' }) };
      if (col === 'Users') return {
        doc: vi.fn().mockReturnValue({}),
        where: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true }) }) }) }),
      };
      return {
        doc: vi.fn().mockReturnValue({
          update: mockCompUpd,
          collection: vi.fn((sub) => sub === 'Private'
            ? { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ billing_key: billingKey, customer_id: customerId }) }) }) }
            : { doc: vi.fn().mockReturnValue({ _kind: sub === 'processedPayments' ? 'processed' : 'other', get: vi.fn().mockResolvedValue({ exists: false }) }) }),
        }),
      };
    }),
    runTransaction: mockRunTx,
  };
}

describe('renewalCharge.fix2', () => {
  const policy = { ...BILLING_POLICY_DEFAULTS };
  const today = '2026-11-15';
  const now = new Date('2026-11-15T00:00:00Z');
  beforeEach(() => { vi.clearAllMocks(); });

  it('거절 → pending FAILED·회사 PAST_DUE', async () => {
    mockPayWithBillingKey.mockResolvedValueOnce({ ok: false, error: 'DECLINED' });
    const mockCompUpd = vi.fn();
    const mockPendUpd = vi.fn();
    const mockRunTx = vi.fn(async (cb) => cb(createStrictTx({
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ billing: { auto_pay: true } }) }),
      create: vi.fn(), update: vi.fn(),
    })));
    const mockDb: any = makeMockDb({ mockCompUpd, mockPendUpd, mockRunTx });

    const res = await processDueRenewal('c1', {
      billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today, attempt: 0 },
      activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 0,
    }, policy, today, now, mockDb);

    expect(res).toEqual({ handled: 'DECLINED', pgCalled: true });
    expect(mockCompUpd).toHaveBeenCalledWith(expect.objectContaining({ 'billing.status': 'PAST_DUE', 'billing.inflight_payment_id': null }));
    expect(mockPendUpd).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', failure_code: 'DECLINED' }));
  });

  it('마지막 거절 → pending FAILED·ENDED·auto_pay false', async () => {
    mockPayWithBillingKey.mockResolvedValueOnce({ ok: false, error: 'DECLINED' });
    const mockCompUpd = vi.fn();
    const mockPendUpd = vi.fn();
    const mockRunTx = vi.fn(async (cb) => cb(createStrictTx({
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ billing: { auto_pay: true } }) }),
      create: vi.fn(), update: vi.fn(),
    })));
    const mockDb: any = makeMockDb({ mockCompUpd, mockPendUpd, mockRunTx });

    const res = await processDueRenewal('c1', {
      billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today, attempt: 2 },
      activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 0,
    }, policy, today, now, mockDb);

    expect(res).toEqual({ handled: 'DECLINED', pgCalled: true });
    expect(mockCompUpd).toHaveBeenCalledWith(expect.objectContaining({ 'billing.status': 'ENDED', 'billing.auto_pay': false }));
    expect(mockPendUpd).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', failure_code: 'DECLINED' }));
  });

  it('사전검사 키 없음 → pending FAILED·PG 0', async () => {
    const mockCompUpd = vi.fn();
    const mockPendUpd = vi.fn();
    const mockRunTx = vi.fn(async (cb) => cb(createStrictTx({
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ billing: { auto_pay: true } }) }),
      create: vi.fn(), update: vi.fn(),
    })));
    const mockDb: any = makeMockDb({ mockCompUpd, mockPendUpd, mockRunTx, billingKey: null });

    const res = await processDueRenewal('c1', {
      billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today, attempt: 0 },
      activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 0,
    }, policy, today, now, mockDb);

    expect(res).toEqual({ handled: 'KEY_INVALID' });
    expect(mockPayWithBillingKey).not.toHaveBeenCalled();
    expect(mockCompUpd).toHaveBeenCalledWith(expect.objectContaining({ 'billing.status': 'ENDED', 'billing.end_reason': 'KEY_INVALID' }));
    expect(mockPendUpd).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', failure_code: 'KEY_INVALID' }));
  });

  it('PG KEY_INVALID → pending FAILED', async () => {
    mockPayWithBillingKey.mockResolvedValueOnce({ ok: false, error: 'KEY_INVALID' });
    const mockCompUpd = vi.fn();
    const mockPendUpd = vi.fn();
    const mockRunTx = vi.fn(async (cb) => cb(createStrictTx({
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ billing: { auto_pay: true } }) }),
      create: vi.fn(), update: vi.fn(),
    })));
    const mockDb: any = makeMockDb({ mockCompUpd, mockPendUpd, mockRunTx });

    const res = await processDueRenewal('c1', {
      billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today, attempt: 0 },
      activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 0,
    }, policy, today, now, mockDb);

    expect(res).toEqual({ handled: 'KEY_INVALID', pgCalled: true });
    expect(mockCompUpd).toHaveBeenCalledWith(expect.objectContaining({ 'billing.status': 'ENDED', 'billing.end_reason': 'KEY_INVALID' }));
    expect(mockPendUpd).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', failure_code: 'KEY_INVALID' }));
  });

  it('정리 NOT_FOUND → pending FAILED·inflight null', async () => {
    mockGetPayment.mockResolvedValueOnce({ ok: false, error: 'NOT_FOUND' });
    const mockCompUpd = vi.fn();
    const mockPendUpd = vi.fn();
    const mockDb: any = makeMockDb({ mockCompUpd, mockPendUpd });

    const res = await processInflightCleanup('c1', { billing: { inflight_payment_id: 'pay_inf', attempt: 1 } }, policy, now, mockDb);
    expect(res).toEqual({ handled: 'INFLIGHT_FAILED' });
    expect(mockCompUpd).toHaveBeenCalledWith(expect.objectContaining({ 'billing.inflight_payment_id': null, 'billing.status': 'PAST_DUE' }));
    expect(mockPendUpd).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', failure_code: 'NOT_FOUND' }));
  });

  it('정리 UNKNOWN → 쓰기 0', async () => {
    mockGetPayment.mockResolvedValueOnce({ ok: false, error: 'UNKNOWN' });
    const mockCompUpd = vi.fn();
    const mockPendUpd = vi.fn();
    const mockDb: any = makeMockDb({ mockCompUpd, mockPendUpd });

    const res = await processInflightCleanup('c1', { billing: { inflight_payment_id: 'pay_inf', attempt: 1 } }, policy, now, mockDb);
    expect(res).toEqual({ handled: 'INFLIGHT_KEPT' });
    expect(mockCompUpd).not.toHaveBeenCalled();
    expect(mockPendUpd).not.toHaveBeenCalled();
  });

  it('생성 pending 필드 및 웹훅 검증 통과', async () => {
    mockPayWithBillingKey.mockResolvedValueOnce({ ok: true });
    mockGetPayment.mockResolvedValueOnce({ ok: true, data: { status: 'PAID' } });
    let captured: any = null;
    const mockRunTx = vi.fn(async (cb) => cb(createStrictTx({
      get: vi.fn().mockImplementation((ref: any) => Promise.resolve({
        exists: ref?._kind !== 'pending' && ref?._kind !== 'processed',
        data: () => ({ subscriptionStatus: 'ACTIVE', billing: { auto_pay: true } }),
      })),
      create: vi.fn((_, d) => { captured = d; }), update: vi.fn(), set: vi.fn(),
    })));
    const mockDb: any = makeMockDb({ mockRunTx, customerId: 'cust_pg_1' });

    const res = await processDueRenewal('c1', {
      billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today },
      activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 0,
    }, policy, today, now, mockDb);

    expect(res.handled).toBe('PAID');
    expect(captured.type).toBe('subscription');
    expect(captured.amount_source).toBe('server');
    expect(captured.uid).toBe('cust_pg_1');
    expect(captured.expires_at.getTime()).toBeGreaterThanOrEqual(now.getTime() + 3 * 24 * 60 * 60 * 1000);

    const paidPayload = { status: 'PAID', currency: 'KRW', amount: { total: captured.amount }, customer: { id: 'cust_pg_1' }, paidAt: now.toISOString() };
    const validRes = validateSubscriptionPayment(captured, paidPayload, { isWebhook: true, requireCustomerId: true });
    expect(validRes.valid).toBe(true);
  });
});
