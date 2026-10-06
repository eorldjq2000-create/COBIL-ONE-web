import { describe, it, expect } from 'vitest';
import {
  planRenewalCharge,
  shouldSendPriceNotice,
  shouldSendPreNotice,
  renewalPaymentId,
  nextChargeOn,
} from './renewalPlan';
import { kstDateStringAfterDays, toKstDate } from '@/lib/kst';

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      assertNoDotsOrUndefined(value);
    }
  }
}

describe('renewalPlan', () => {
  const chargeOn = '2026-11-15';
  const sent30DaysPrior = kstDateStringAfterDays(-30, toKstDate(chargeOn)!);

  it('계획: 같음 및 인하', () => {
    const p1 = planRenewalCharge({ locked: 50000, current: 50000, chargeOn });
    expect(p1).toEqual({ action: 'CHARGE', amount: 50000, updatedLockedAmount: 50000, reason: 'CURRENT_LEQ_LOCKED' });
    assertNoDotsOrUndefined(p1);

    const p2 = planRenewalCharge({ locked: 50000, current: 40000, chargeOn });
    expect(p2).toEqual({ action: 'CHARGE', amount: 40000, updatedLockedAmount: 40000, reason: 'CURRENT_LEQ_LOCKED' });
    assertNoDotsOrUndefined(p2);
  });

  it('계획: 인상+동의, 동의액 < 현재', () => {
    const p1 = planRenewalCharge({
      locked: 50000, current: 60000,
      notice: { status: 'CONSENTED', to_amount: 60000, sent_on: sent30DaysPrior }, chargeOn,
    });
    expect(p1).toEqual({ action: 'CHARGE', amount: 60000, updatedLockedAmount: 60000, reason: 'PRICE_INCREASE_CONSENTED' });

    const p2 = planRenewalCharge({
      locked: 50000, current: 60000,
      notice: { status: 'CONSENTED', to_amount: 55000, sent_on: sent30DaysPrior }, chargeOn,
    });
    expect(p2).toEqual({ action: 'CHARGE', amount: 55000, updatedLockedAmount: 55000, reason: 'PRICE_INCREASE_CONSENTED' });
    assertNoDotsOrUndefined(p2);
  });

  it('계획: 인상+미동의(PENDING/DECLINED) -> END_NO_CONSENT', () => {
    const p1 = planRenewalCharge({
      locked: 50000, current: 60000,
      notice: { status: 'PENDING', to_amount: 60000, sent_on: sent30DaysPrior }, chargeOn,
    });
    expect(p1).toEqual({ action: 'END_NO_CONSENT', reason: 'PRICE_INCREASE_NOT_CONSENTED' });

    const p2 = planRenewalCharge({
      locked: 50000, current: 60000,
      notice: { status: 'DECLINED', to_amount: 60000, sent_on: sent30DaysPrior }, chargeOn,
    });
    expect(p2).toEqual({ action: 'END_NO_CONSENT', reason: 'PRICE_INCREASE_NOT_CONSENTED' });
  });

  it('계획: 인상+고지없음, 늦은 고지 -> 종전 금액 청구', () => {
    const p1 = planRenewalCharge({ locked: 50000, current: 60000, notice: null, chargeOn });
    expect(p1).toEqual({ action: 'CHARGE', amount: 50000, updatedLockedAmount: 50000, reason: 'PRICE_INCREASE_NO_NOTICE' });

    const lateSent = kstDateStringAfterDays(-20, toKstDate(chargeOn)!);
    const p2 = planRenewalCharge({
      locked: 50000, current: 60000,
      notice: { status: 'CONSENTED', to_amount: 60000, sent_on: lateSent }, chargeOn,
    });
    expect(p2).toEqual({ action: 'CHARGE', amount: 50000, updatedLockedAmount: 50000, reason: 'PRICE_INCREASE_NO_NOTICE' });
  });

  it('shouldSendPriceNotice: 정확히 30일 전만 발송', () => {
    expect(shouldSendPriceNotice(sent30DaysPrior, chargeOn, 60000, 50000, null)).toBe(true);
    expect(shouldSendPriceNotice(sent30DaysPrior, chargeOn, 50000, 50000, null)).toBe(false);
    expect(shouldSendPriceNotice(sent30DaysPrior, chargeOn, 60000, 50000, { id: chargeOn })).toBe(false);

    const dayBefore = kstDateStringAfterDays(-31, toKstDate(chargeOn)!);
    expect(shouldSendPriceNotice(dayBefore, chargeOn, 60000, 50000, null)).toBe(false);
  });

  it('shouldSendPreNotice: 7일 전 및 1회 발송 제한', () => {
    const day7 = kstDateStringAfterDays(-7, toKstDate(chargeOn)!);
    expect(shouldSendPreNotice(day7, chargeOn, 7, undefined)).toBe(true);
    expect(shouldSendPreNotice(day7, chargeOn, 7, chargeOn)).toBe(false);

    const day6 = kstDateStringAfterDays(-6, toKstDate(chargeOn)!);
    expect(shouldSendPreNotice(day6, chargeOn, 7, undefined)).toBe(false);
  });

  it('renewalPaymentId & nextChargeOn', () => {
    const id1 = renewalPaymentId('comp_test_123', '20261115', 1);
    const id2 = renewalPaymentId('comp_test_123', '20261115', 1);
    expect(id1).toBe(id2);
    expect(id1.length).toBeLessThanOrEqual(64);
    expect(/^[A-Za-z0-9_]+$/.test(id1)).toBe(true);

    const end = new Date('2026-11-15T14:59:59.999Z');
    expect(nextChargeOn(end, 1)).toBe('2026-11-14');
  });
});
