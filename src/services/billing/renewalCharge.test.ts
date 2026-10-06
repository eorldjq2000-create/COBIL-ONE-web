import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processInflightCleanup, processDueRenewal } from './renewalCharge';
import { BILLING_POLICY_DEFAULTS } from '@/lib/billing/billingPolicy';

const mockPayWithBillingKey = vi.fn();
const mockGetPayment = vi.fn();

vi.mock('@/lib/billing/portoneBilling', () => ({
  payWithBillingKey: (...args: any[]) => mockPayWithBillingKey(...args),
  getPayment: (...args: any[]) => mockGetPayment(...args),
}));

vi.mock('../notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: vi.fn().mockResolvedValue(undefined) },
}));

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) assertNoDotsOrUndefined(value);
  }
}

describe('renewalCharge', () => {
  const policy = { ...BILLING_POLICY_DEFAULTS };
  const today = '2026-11-15';
  const now = new Date('2026-11-15T00:00:00Z');

  beforeEach(() => { vi.clearAllMocks(); });

  describe('processInflightCleanup', () => {
    it('UNKNOWN 응답 시 inflight 유지 및 쓰기 0회', async () => {
      mockGetPayment.mockResolvedValueOnce({ ok: false, error: 'UNKNOWN' });
      const mockUpdate = vi.fn();
      const mockDb: any = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ update: mockUpdate }) }) };
      const res = await processInflightCleanup('c1', { billing: { inflight_payment_id: 'pay_inf' } }, policy, now, mockDb);
      expect(res).toEqual({ handled: 'INFLIGHT_KEPT' });
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('PAID 응답 시 applyRenewalPayment 실행', async () => {
      mockGetPayment.mockResolvedValueOnce({ ok: true, data: { status: 'PAID' } });
      const mockPendingGet = vi.fn().mockResolvedValue({ data: () => ({ company_code: 'c1', uid: 'u1', amount: 10000 }) });
      const mockRunTx = vi.fn().mockImplementation(async (cb) => {
        await cb({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }), update: vi.fn(), set: vi.fn() });
      });
      const mockDb: any = {
        collection: vi.fn((col) => col === 'PendingPayments'
          ? { doc: vi.fn().mockReturnValue({ get: mockPendingGet }) }
          : { doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({}) }) }) }),
        runTransaction: mockRunTx,
      };
      const res = await processInflightCleanup('c1', { billing: { inflight_payment_id: 'pay_inf' } }, policy, now, mockDb);
      expect(res).toEqual({ handled: 'INFLIGHT_APPLIED' });
      expect(mockRunTx).toHaveBeenCalled();
    });

    it('FAILED 응답이고 마지막 시도이면 ENDED 및 PAYMENT_FAILED', async () => {
      mockGetPayment.mockResolvedValueOnce({ ok: true, data: { status: 'FAILED' } });
      const mockUpdate = vi.fn();
      const mockDb: any = {
        collection: vi.fn((col) => col === 'Users'
          ? { where: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true }) }) }) }) }
          : { doc: vi.fn().mockReturnValue({ update: mockUpdate }) }),
      };
      const res = await processInflightCleanup('c1', { billing: { inflight_payment_id: 'pay_inf', attempt: 3 } }, policy, now, mockDb);
      expect(res).toEqual({ handled: 'INFLIGHT_FAILED' });
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ 'billing.status': 'ENDED', 'billing.end_reason': 'PAYMENT_FAILED', 'billing.auto_pay': false }));
      assertNoDotsOrUndefined({ res });
    });
  });

  describe('processDueRenewal', () => {
    it('전액 크레딧 결제: PG 호출 0회 및 CHARGED_CREDITS', async () => {
      const mockRunTx = vi.fn().mockImplementation(async (cb) => {
        await cb({
          get: vi.fn().mockImplementation((ref: any) => Promise.resolve({
            exists: ref?._kind !== 'pending' && ref?._kind !== 'processed',
            data: () => ({ subscriptionStatus: 'ACTIVE', billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today }, activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 50000 }),
          })),
          create: vi.fn(), update: vi.fn(), set: vi.fn(),
        });
      });
      const mockDb: any = {
        collection: vi.fn((col) => {
          if (col === 'SystemConfig') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({}) }) }) };
          if (col === 'PendingPayments') return { doc: vi.fn().mockReturnValue({ _kind: 'pending' }) };
          return {
            doc: vi.fn().mockReturnValue({
              _kind: 'company',
              collection: vi.fn((sub) => ({ doc: vi.fn().mockReturnValue({ _kind: sub === 'processedPayments' ? 'processed' : 'other', get: vi.fn().mockResolvedValue({ exists: false }) }) })),
            }),
            where: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true }) }) }) }),
          };
        }),
        runTransaction: mockRunTx,
      };
      const res = await processDueRenewal('c1', { billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today }, activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 50000 }, policy, today, now, mockDb);
      expect(res).toEqual({ handled: 'CHARGED_CREDITS' });
      expect(mockPayWithBillingKey).not.toHaveBeenCalled();
    });

    it('카드 거절(DECLINED) 시 PAST_DUE 반영 및 알림', async () => {
      mockPayWithBillingKey.mockResolvedValueOnce({ ok: false, error: 'DECLINED' });
      const mockUpdate = vi.fn();
      const mockRunTx = vi.fn().mockImplementation(async (cb) => {
        await cb({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ billing: { auto_pay: true, next_charge_on: today } }) }), create: vi.fn(), update: vi.fn() });
      });
      const mockDb: any = {
        collection: vi.fn((col) => {
          if (col === 'SystemConfig') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({}) }) }) };
          if (col === 'Users') return { where: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true }) }) }) }) };
          return {
            doc: vi.fn().mockReturnValue({
              update: mockUpdate,
              collection: vi.fn((sub) => sub === 'Private'
                ? { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ billing_key: 'bk_1' }) }) }) }
                : { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
            }),
          };
        }),
        runTransaction: mockRunTx,
      };
      const res = await processDueRenewal('c1', { billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today, attempt: 0 }, activeModules: { core: { status: 'ACTIVE' } }, serviceCredits: 0 }, policy, today, now, mockDb);
      expect(res).toEqual({ handled: 'DECLINED', pgCalled: true });
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ 'billing.status': 'PAST_DUE', 'billing.last_failure': { code: 'DECLINED', at: now } }));
    });

    it('시간초과(UNKNOWN) 시 inflight 유지 및 쓰기 0건', async () => {
      mockPayWithBillingKey.mockResolvedValueOnce({ ok: false, error: 'UNKNOWN' });
      const mockUpdate = vi.fn();
      const mockRunTx = vi.fn().mockImplementation(async (cb) => {
        await cb({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ billing: { auto_pay: true, next_charge_on: today } }) }), create: vi.fn(), update: vi.fn() });
      });
      const mockDb: any = {
        collection: vi.fn((col) => {
          if (col === 'SystemConfig') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({}) }) }) };
          return {
            doc: vi.fn().mockReturnValue({
              update: mockUpdate,
              collection: vi.fn((sub) => sub === 'Private'
                ? { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ billing_key: 'bk_1' }) }) }) }
                : { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
            }),
          };
        }),
        runTransaction: mockRunTx,
      };
      const res = await processDueRenewal('c1', { billing: { auto_pay: true, locked_amount: 50000, next_charge_on: today }, activeModules: { core: { status: 'ACTIVE' } } }, policy, today, now, mockDb);
      expect(res).toEqual({ handled: 'INFLIGHT_KEPT', pgCalled: true });
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });
});
