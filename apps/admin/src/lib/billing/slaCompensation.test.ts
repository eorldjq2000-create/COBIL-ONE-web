import { describe, it, expect } from 'vitest';
import {
  calculateCompensationDays,
  calculateIncidentDurationHours,
} from './slaCompensation';
import { DEFAULT_BILLING_POLICY } from './billingPolicy';

describe('slaCompensation', () => {
  const tiers = DEFAULT_BILLING_POLICY.sla_tiers; // 3h->1d, 12h->3d, 24h->7d

  describe('tier boundary tests', () => {
    it('2h 59m (2.983h) -> 0 days', () => {
      const hours = 2 + 59 / 60;
      expect(calculateCompensationDays(hours, tiers)).toBe(0);
    });

    it('3h (3.0h) -> 1 day', () => {
      expect(calculateCompensationDays(3, tiers)).toBe(1);
    });

    it('11h 59m (11.983h) -> 1 day', () => {
      const hours = 11 + 59 / 60;
      expect(calculateCompensationDays(hours, tiers)).toBe(1);
    });

    it('12h (12.0h) -> 3 days', () => {
      expect(calculateCompensationDays(12, tiers)).toBe(3);
    });

    it('23h 59m (23.983h) -> 3 days', () => {
      const hours = 23 + 59 / 60;
      expect(calculateCompensationDays(hours, tiers)).toBe(3);
    });

    it('24h (24.0h) -> 7 days', () => {
      expect(calculateCompensationDays(24, tiers)).toBe(7);
    });

    it('48h -> 7 days', () => {
      expect(calculateCompensationDays(48, tiers)).toBe(7);
    });
  });

  describe('exempt reason tests', () => {
    it('returns 0 days when exempt_reason is provided', () => {
      expect(calculateCompensationDays(100, tiers, '사전 공지 점검')).toBe(0);
      expect(calculateCompensationDays(24, tiers, 'CUSTOMER_FAULT')).toBe(0);
      expect(calculateCompensationDays(12, tiers, 'FORCE_MAJEURE')).toBe(0);
    });

    it('returns regular days when exempt_reason is empty or null', () => {
      expect(calculateCompensationDays(24, tiers, null)).toBe(7);
      expect(calculateCompensationDays(24, tiers, '')).toBe(7);
      expect(calculateCompensationDays(24, tiers, '   ')).toBe(7);
    });
  });

  describe('calculateIncidentDurationHours', () => {
    it('calculates duration correctly', () => {
      const start = '2026-10-06T10:00:00Z';
      const end = '2026-10-06T13:00:00Z'; // 3 hours
      expect(calculateIncidentDurationHours(start, end)).toBe(3);
    });

    it('returns 0 when end is before start', () => {
      const start = '2026-10-06T13:00:00Z';
      const end = '2026-10-06T10:00:00Z';
      expect(calculateIncidentDurationHours(start, end)).toBe(0);
    });
  });
});
