import { describe, expect, it } from 'vitest';
import {
  canonicalizeJson,
  hashRequestBody,
  hashSubscriptionIdempotencyKey,
  normalizePricingVersion,
  validateAndCalculateExtraSeats,
  checkCapacityAgainstUsage,
} from './seatPurchase';

describe('seatPurchase unit tests', () => {
  it('canonicalizeJson sorts keys deterministically', () => {
    const objA = { b: 2, a: 1, c: { y: 2, x: 1 } };
    const objB = { a: 1, c: { x: 1, y: 2 }, b: 2 };
    expect(canonicalizeJson(objA)).toBe(canonicalizeJson(objB));
    expect(hashRequestBody(objA)).toBe(hashRequestBody(objB));
  });

  it('hashSubscriptionIdempotencyKey hashes company, uid, key', () => {
    const h1 = hashSubscriptionIdempotencyKey('COMP_A', 'USER_1', 'KEY_1');
    const h2 = hashSubscriptionIdempotencyKey('COMP_A', 'USER_1', 'KEY_1');
    const h3 = hashSubscriptionIdempotencyKey('COMP_B', 'USER_1', 'KEY_1');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('normalizePricingVersion handles null, timestamps, and invalid types', () => {
    expect(normalizePricingVersion(null)).toBe('v0');
    expect(normalizePricingVersion(undefined)).toBe('v0');
    expect(normalizePricingVersion({ toMillis: () => 1700000000000 })).toBe('1700000000000');
    expect(normalizePricingVersion({ _seconds: 1700000, _nanoseconds: 500000000 })).toBe('1700000500');
    expect(normalizePricingVersion(new Date(1700000000000))).toBe('1700000000000');
    expect(normalizePricingVersion(1700000000000)).toBe('1700000000000');
    expect(normalizePricingVersion('1700000000000')).toBe('1700000000000');
    expect(() => normalizePricingVersion('invalid_version')).toThrow();
  });

  it('validateAndCalculateExtraSeats rejects unknown modules or invalid numbers', () => {
    const pricing = { ['updatedAt']: 1700000000000, seatPriceSales: 3000 };
    const res1 = validateAndCalculateExtraSeats({ sales: true }, { unknownMod: 2 }, pricing);
    expect(res1.valid).toBe(false);
    expect(res1.error).toBe('EXTRA_SEATS_INVALID');

    const res2 = validateAndCalculateExtraSeats({ sales: true }, { sales: -1 }, pricing);
    expect(res2.valid).toBe(false);

    const res3 = validateAndCalculateExtraSeats({ sales: true }, { sales: 501 }, pricing);
    expect(res3.valid).toBe(false);

    const res4 = validateAndCalculateExtraSeats({ sales: true }, { sales: 1.5 }, pricing);
    expect(res4.valid).toBe(false);
  });

  it('validateAndCalculateExtraSeats rejects unselected modules or 0 unit price', () => {
    const pricing = { ['updatedAt']: 1700000000000, seatPriceSales: 3000, seatPriceCore: 0 };
    const res1 = validateAndCalculateExtraSeats({ sales: false }, { sales: 3 }, pricing);
    expect(res1.valid).toBe(false);
    expect(res1.error).toBe('EXTRA_SEATS_INVALID');

    const res2 = validateAndCalculateExtraSeats({ core: true }, { core: 2 }, pricing);
    expect(res2.valid).toBe(false);
    expect(res2.error).toBe('EXTRA_SEATS_NOT_FOR_SALE');
  });

  it('validateAndCalculateExtraSeats calculates correct amounts and pricing version', () => {
    const pricing = {
      ['updatedAt']: 1700000000000,
      seatPriceSales: 3000,
      seatPriceFinance: 5000,
    };
    const res = validateAndCalculateExtraSeats(
      { sales: true, finance: true },
      { sales: 3, finance: 2 },
      pricing
    );
    expect(res.valid).toBe(true);
    expect(res.extraSeats.sales).toBe(3);
    expect(res.extraSeats.finance).toBe(2);
    expect(res.seatUnitPrices.sales).toBe(3000);
    expect(res.seatUnitPrices.finance).toBe(5000);
    expect(res.seatAmount).toBe(3 * 3000 + 2 * 5000);
    expect(res.pricingVersion).toBe('1700000000000');
  });

  it('checkCapacityAgainstUsage detects capacity shortages correctly', () => {
    const tally = {
      core: { assigned: 2, pending: 0, used: 2 },
      production: { assigned: 0, pending: 0, used: 0 },
      sales: { assigned: 7, pending: 2, used: 9 }, // used 9
      finance: { assigned: 3, pending: 1, used: 4 },
      hr: { assigned: 0, pending: 0, used: 0 },
      approval: { assigned: 0, pending: 0, used: 0 },
      scm: { assigned: 0, pending: 0, used: 0 },
      qms: { assigned: 0, pending: 0, used: 0 },
    };
    const pricing = { seatIncludedSales: 5 };
    const company = { moduleSeats: { sales: {} } }; // included 5 (bonus 없음)

    const check1 = checkCapacityAgainstUsage({ sales: true }, { sales: 2 }, company, pricing, tally);
    // capacity: 5 + 2 = 7 < used 9
    expect(check1.ok).toBe(false);
    expect(check1.failedModule).toBe('sales');
    expect(check1.capacity).toBe(7);
    expect(check1.required).toBe(9);

    const check2 = checkCapacityAgainstUsage({ sales: true }, { sales: 4 }, company, pricing, tally);
    // capacity: 5 + 4 = 9 >= used 9
    expect(check2.ok).toBe(true);
  });
});
