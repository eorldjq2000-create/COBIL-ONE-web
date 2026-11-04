import { describe, it, expect } from 'vitest';
import { computeSubscriptionRefundUpdates } from './subscriptionRefundPlan';
import { FieldValue } from 'firebase-admin/firestore';

describe('subscriptionRefundPlan', () => {
  const dummyTimestamp = new Date('2026-10-06T12:00:00Z');

  it('INITIAL: revokes purchased modules and sets EXPIRED if no modules left', () => {
    const res = computeSubscriptionRefundUpdates({
      companyData: { activeModules: { core: { status: 'ACTIVE' }, hr: { status: 'ACTIVE' } } },
      userData: { activeModules: { core: { status: 'ACTIVE' }, hr: { status: 'ACTIVE' } } },
      paymentData: { charge_kind: 'INITIAL', id: 'pay1', purchased_modules: ['core', 'hr'] },
      serverTimestamp: dummyTimestamp
    });

    expect(res.companyUpdates['activeModules.core.status']).toBe('REFUNDED');
    expect(res.companyUpdates['activeModules.hr.status']).toBe('REFUNDED');
    expect(res.companyUpdates['subscriptionStatus']).toBe('EXPIRED');
    expect(res.userUpdates['subscriptionStatus']).toBe('EXPIRED');
  });

  it('MID_TERM: revokes added modules and reverts seat changes', () => {
    const res = computeSubscriptionRefundUpdates({
      companyData: { activeModules: { qms: { status: 'ACTIVE' }, core: { status: 'ACTIVE' } } },
      userData: { activeModules: { qms: { status: 'ACTIVE' } } },
      paymentData: { 
        charge_kind: 'MID_TERM', 
        id: 'pay2', 
        added_modules: ['qms'],
        seat_changes: { core: { from: 5, to: 10 } }
      },
      serverTimestamp: dummyTimestamp
    });

    expect(res.companyUpdates['activeModules.qms.status']).toBe('REFUNDED');
    expect(res.companyUpdates['activeModules.core.paid_seats']).toBe(5);
    expect(res.companyUpdates['subscriptionStatus']).toBeUndefined();
  });

  it('RENEWAL: calculates reverted date correctly', () => {
    const res = computeSubscriptionRefundUpdates({
      companyData: { subscription_end_date: '2026-12-31T23:59:59.999Z' },
      userData: {},
      paymentData: {
        charge_kind: 'RENEWAL',
        previous_end_date: '2026-10-31T23:59:59.999Z',
        new_end_date: '2026-11-30T23:59:59.999Z'
      },
      serverTimestamp: dummyTimestamp
    });

    expect(res.companyUpdates['subscription_end_date']).toBe('2026-12-01T23:59:59.999Z');
    expect(res.companyUpdates['subscriptionStatus']).toBeUndefined();
  });

  it('SAME_CONFIG: calculates reverted date and expires if reverted is past', () => {
    const res = computeSubscriptionRefundUpdates({
      companyData: { subscription_end_date: '2026-10-31T23:59:59.999Z' },
      userData: {},
      paymentData: {
        charge_kind: 'SAME_CONFIG',
        previous_end_date: '2026-09-30T23:59:59.999Z',
        new_end_date: '2026-10-31T23:59:59.999Z'
      },
      serverTimestamp: new Date('2026-11-15T00:00:00Z') // After reverted date
    });

    expect(res.companyUpdates['subscription_end_date']).toBe('2026-09-30T23:59:59.999Z');
    expect(res.companyUpdates['subscriptionStatus']).toBe('EXPIRED');
  });

  it('applies common fields and credit restore', () => {
    const res = computeSubscriptionRefundUpdates({
      companyData: {},
      userData: {},
      paymentData: { charge_kind: 'INITIAL', credits_applied: 5000 },
      serverTimestamp: dummyTimestamp
    });

    expect(res.companyUpdates['billing.auto_pay']).toBe(false);
    expect(res.companyUpdates['billing.status']).toBe('ENDED');
    expect(res.companyUpdates['billing.end_reason']).toBe('REFUNDED');
    expect(res.companyUpdates['billing.auto_renew']).toBe(false);
  });
});
