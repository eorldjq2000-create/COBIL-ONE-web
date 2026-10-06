import { describe, it, expect } from 'vitest';
import { extractPaymentRecordFields } from './paymentRecordFields';

describe('paymentRecordFields', () => {
  const now = new Date('2026-10-06T15:00:00Z');
  const newEndDate = new Date('2026-11-06T15:00:00Z');

  it('charge_kind RENEWAL', () => {
    const res = extractPaymentRecordFields({
      isRenewal: true, isMidTerm: false,
      companyData: { subscription_end_date: new Date('2026-10-06T15:00:00Z') },
      selectedModules: {}, extraSeats: {}, now, newEndDate
    });
    expect(res.charge_kind).toBe('RENEWAL');
    expect(res.period_start).toEqual(now);
    expect(res.previous_end_date).toEqual(new Date('2026-10-06T15:00:00Z'));
    expect(res.new_end_date).toEqual(newEndDate);
  });

  it('charge_kind MID_TERM added_modules and seat_changes', () => {
    const res = extractPaymentRecordFields({
      isRenewal: false, isMidTerm: true,
      companyData: {
        activeModules: { core: { status: 'ACTIVE' } },
        moduleSeats: { core: { extra: 5 } }
      },
      selectedModules: { core: true, sales: true },
      extraSeats: { core: 10, sales: 0 },
      now, newEndDate
    });
    expect(res.charge_kind).toBe('MID_TERM');
    expect(res.added_modules).toEqual(['sales']);
    expect(res.seat_changes).toEqual({ core: { from: 5, to: 10 } });
  });

  it('charge_kind SAME_CONFIG', () => {
    const res = extractPaymentRecordFields({
      isRenewal: false, isMidTerm: false,
      companyData: {
        subscriptionStatus: 'ACTIVE',
        subscription_end_date: new Date('2026-10-10T15:00:00Z')
      },
      selectedModules: {}, extraSeats: {}, now, newEndDate
    });
    expect(res.charge_kind).toBe('SAME_CONFIG');
    expect(res.previous_end_date).toEqual(new Date('2026-10-10T15:00:00Z'));
  });

  it('charge_kind INITIAL', () => {
    const res = extractPaymentRecordFields({
      isRenewal: false, isMidTerm: false,
      companyData: {},
      selectedModules: {}, extraSeats: {}, now, newEndDate
    });
    expect(res.charge_kind).toBe('INITIAL');
    expect(res.previous_end_date).toBeNull();
  });
});
