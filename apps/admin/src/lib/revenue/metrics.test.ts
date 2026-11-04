import { describe, it, expect } from 'vitest';
import {
  getKstMonthRange,
  isDateInKstMonth,
  calculateCompanyMrr,
  calculateMonthlyNetRevenue,
  calculateMrrMovement,
  calculateChurnRate,
  calculateTrialConversion,
  calculateModuleBreakdown,
} from './metrics';
import { CompanyRevenueRecord, PaymentRecord, RefundRecord } from './types';

describe('ADM-F2a: Revenue Metrics Pure Functions', () => {
  const range202611 = getKstMonthRange('202611');

  it('1. 연 결제 ÷ 12 (연간 구독 월 환산 검증)', () => {
    const monthlyComp: CompanyRevenueRecord = {
      company_code: 'COMP_M',
      subscriptionStatus: 'ACTIVE',
      billingCycle: 'MONTHLY',
      activeModules: ['core', 'finance'], // 50000 + 30000 = 80000
    };
    const yearlyComp: CompanyRevenueRecord = {
      company_code: 'COMP_Y',
      subscriptionStatus: 'ACTIVE',
      billingCycle: 'YEARLY',
      activeModules: ['core', 'finance'], // 80000 / 12 = 6667
    };
    const inactiveComp: CompanyRevenueRecord = {
      company_code: 'COMP_INACT',
      subscriptionStatus: 'EXPIRED',
      billingCycle: 'MONTHLY',
      activeModules: ['core'],
    };

    expect(calculateCompanyMrr(monthlyComp)).toBe(80000);
    expect(calculateCompanyMrr(yearlyComp)).toBe(6667);
    expect(calculateCompanyMrr(inactiveComp)).toBe(0);
  });

  it('2. 환불 차감 (Gross 결제액 - 확정 환불액 = Net Revenue)', () => {
    const payments: PaymentRecord[] = [
      { payment_id: 'p1', amount: 100000, status: 'paid', paid_at: new Date('2026-11-05T00:00:00Z') },
      { payment_id: 'p2', amount: 50000, status: 'success', paid_at: new Date('2026-11-10T00:00:00Z') },
      { payment_id: 'p3', amount: 30000, status: 'failed', paid_at: new Date('2026-11-12T00:00:00Z') },
      { payment_id: 'p4', amount: 70000, status: 'paid', paid_at: new Date('2026-10-25T00:00:00Z') }, // 전월
    ];
    const refunds: RefundRecord[] = [
      { refund_id: 'r1', amount: 20000, status: 'completed', refunded_at: new Date('2026-11-15T00:00:00Z') },
      { refund_id: 'r2', amount: 10000, status: 'approved', refunded_at: new Date('2026-11-20T00:00:00Z') },
      { refund_id: 'r3', amount: 5000, status: 'requested', refunded_at: new Date('2026-11-21T00:00:00Z') },
    ];

    const result = calculateMonthlyNetRevenue(payments, refunds, range202611);
    expect(result.gross_revenue).toBe(150000);
    expect(result.refund_amount).toBe(30000);
    expect(result.refund_count).toBe(2);
    expect(result.net_revenue).toBe(120000);
  });

  it('3. KST 월 경계 (23:59:59.999 포함 및 00:00:00.000 경계 분리)', () => {
    // 2026년 11월 1일 00:00:00 KST = 2026-10-31 15:00:00 UTC
    // 2026년 11월 30일 23:59:59.999 KST = 2026-11-30 14:59:59.999 UTC
    const exactStart = new Date('2026-10-31T15:00:00.000Z');
    const oneMsBeforeStart = new Date('2026-10-31T14:59:59.999Z');
    const exactEnd = new Date('2026-11-30T14:59:59.999Z');
    const oneMsAfterEnd = new Date('2026-11-30T15:00:00.000Z');

    expect(isDateInKstMonth(exactStart, range202611)).toBe(true);
    expect(isDateInKstMonth(oneMsBeforeStart, range202611)).toBe(false);
    expect(isDateInKstMonth(exactEnd, range202611)).toBe(true);
    expect(isDateInKstMonth(oneMsAfterEnd, range202611)).toBe(false);
  });

  it('4. 체험 전환 30일 경계 (30일 이내 성공 vs 31일 초과 제외)', () => {
    // KST 11월 5일 정오 체험 종료
    const trialEnd = new Date('2026-11-05T03:00:00Z');
    const exactDay30 = new Date(trialEnd.getTime() + 30 * 24 * 60 * 60 * 1000);
    const day31 = new Date(trialEnd.getTime() + 31 * 24 * 60 * 60 * 1000);

    const companies: CompanyRevenueRecord[] = [
      { company_code: 'c1', subscriptionStatus: 'ACTIVE', trial_ends_at: trialEnd, first_paid_at: exactDay30 },
      { company_code: 'c2', subscriptionStatus: 'ACTIVE', trial_ends_at: trialEnd, first_paid_at: day31 },
      { company_code: 'c3', subscriptionStatus: 'EXPIRED', trial_ends_at: trialEnd, first_paid_at: null },
      { company_code: 'c4', subscriptionStatus: 'ACTIVE', trial_ends_at: new Date('2026-10-01T00:00:00Z'), first_paid_at: exactDay30 }, // 전월 종료
    ];

    const result = calculateTrialConversion(companies, range202611);
    expect(result.trial_ended_count).toBe(3); // c1, c2, c3
    expect(result.trial_converted_count).toBe(1); // c1만 30일 이내
    expect(result.trial_conversion_rate).toBe(33.33);
  });

  it('5. 신규/확장/축소/이탈 MRR movement 계산', () => {
    const prev = new Map<string, number>([
      ['C_STABLE', 50000],
      ['C_EXPAND', 50000],
      ['C_CONTRACT', 80000],
      ['C_CHURN', 40000],
    ]);
    const curr = new Map<string, number>([
      ['C_STABLE', 50000],
      ['C_EXPAND', 90000], // +40000
      ['C_CONTRACT', 30000], // -50000
      ['C_CHURN', 0], // -40000
      ['C_NEW', 60000], // +60000
    ]);

    const movement = calculateMrrMovement(prev, curr);
    expect(movement.new_mrr).toBe(60000);
    expect(movement.expansion_mrr).toBe(40000);
    expect(movement.contraction_mrr).toBe(50000);
    expect(movement.churned_mrr).toBe(40000);
    expect(movement.net_new_mrr).toBe(10000); // 60000 + 40000 - 50000 - 40000 = 10000
  });

  it('6. 이탈률 계산 (Churn Rate)', () => {
    expect(calculateChurnRate(2, 20)).toBe(10);
    expect(calculateChurnRate(0, 0)).toBe(0);
  });

  it('7. 모듈별 매출 및 MRR 배분', () => {
    const companies: CompanyRevenueRecord[] = [
      { company_code: 'c1', subscriptionStatus: 'ACTIVE', activeModules: ['core', 'sales'] },
    ];
    const payments: PaymentRecord[] = [
      { payment_id: 'p1', amount: 60000, status: 'paid', paid_at: new Date('2026-11-05T00:00:00Z'), purchased_modules: ['core', 'sales'] },
    ];
    const breakdown = calculateModuleBreakdown(payments, companies, undefined, range202611);
    expect(breakdown.core.active_count).toBe(1);
    expect(breakdown.sales.active_count).toBe(1);
    expect(breakdown.core.revenue).toBe(30000);
    expect(breakdown.sales.revenue).toBe(30000);
  });
});
