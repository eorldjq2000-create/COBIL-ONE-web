import { describe, it, expect } from 'vitest';
import {
  isBankBusinessDay,
  addCalendarDays,
  nextBusinessDayOnOrAfter,
  bankingDaysElapsed,
  presentationDeadline,
  isStale,
} from './ucpDates';

describe('ucpDates - UCP 600 Date Calculations', () => {
  describe('isBankBusinessDay', () => {
    it('correctly identifies weekend and business days', () => {
      expect(isBankBusinessDay('2026-10-10')).toBe(false); // Saturday
      expect(isBankBusinessDay('2026-10-11')).toBe(false); // Sunday
      expect(isBankBusinessDay('2026-10-12')).toBe(true);  // Monday
    });

    it('excludes specified bank holidays', () => {
      expect(isBankBusinessDay('2026-10-12', ['2026-10-12'])).toBe(false);
      expect(isBankBusinessDay('2026-10-13', ['2026-10-12'])).toBe(true);
    });

    it('returns false for invalid date strings', () => {
      expect(isBankBusinessDay('2026-02-30')).toBe(false);
      expect(isBankBusinessDay('invalid')).toBe(false);
    });
  });

  describe('addCalendarDays', () => {
    it('adds positive calendar days across months and leap boundaries', () => {
      expect(addCalendarDays('2026-10-10', 1)).toBe('2026-10-11');
      expect(addCalendarDays('2026-10-10', 21)).toBe('2026-10-31');
      expect(addCalendarDays('2026-10-31', 1)).toBe('2026-11-01');
      expect(addCalendarDays('2026-02-28', 1)).toBe('2026-03-01'); // 2026 is non-leap
    });

    it('returns null on invalid date format or non-integer', () => {
      expect(addCalendarDays('2026-02-30', 1)).toBeNull();
      expect(addCalendarDays('invalid', 5)).toBeNull();
    });
  });

  describe('nextBusinessDayOnOrAfter', () => {
    it('returns the same day if already a business day', () => {
      expect(nextBusinessDayOnOrAfter('2026-10-09')).toBe('2026-10-09');
    });

    it('rolls over weekend to Monday', () => {
      expect(nextBusinessDayOnOrAfter('2026-10-10')).toBe('2026-10-12');
      expect(nextBusinessDayOnOrAfter('2026-10-11')).toBe('2026-10-12');
    });

    it('rolls over Monday if it is a holiday to Tuesday', () => {
      expect(nextBusinessDayOnOrAfter('2026-10-10', ['2026-10-12'])).toBe('2026-10-13');
    });

    it('returns null for invalid date', () => {
      expect(nextBusinessDayOnOrAfter('invalid')).toBeNull();
    });
  });

  describe('bankingDaysElapsed', () => {
    it('calculates 5 business days boundary from Friday presentation', () => {
      // Presentation on Friday 2026-10-09
      // Next day starts Sat 10(x), Sun 11(x), Mon 12(1), Tue 13(2), Wed 14(3), Thu 15(4), Fri 16(5)
      const res5 = bankingDaysElapsed('2026-10-09', '2026-10-16');
      expect(res5).toEqual({ elapsed: 5, isExamPeriodOver: false });

      // Following Monday 2026-10-19 is 6 business days -> over period
      const res6 = bankingDaysElapsed('2026-10-09', '2026-10-19');
      expect(res6).toEqual({ elapsed: 6, isExamPeriodOver: true });
    });

    it('accounts for bank holiday shifting the count by 1 day', () => {
      const holidays = ['2026-10-14'];
      const resFri = bankingDaysElapsed('2026-10-09', '2026-10-16', holidays);
      expect(resFri).toEqual({ elapsed: 4, isExamPeriodOver: false });

      const resMon = bankingDaysElapsed('2026-10-09', '2026-10-19', holidays);
      expect(resMon).toEqual({ elapsed: 5, isExamPeriodOver: false });
    });

    it('returns null on invalid date strings', () => {
      expect(bankingDaysElapsed('invalid', '2026-10-10')).toBeNull();
      expect(bankingDaysElapsed('2026-10-10', 'invalid')).toBeNull();
    });
  });

  describe('presentationDeadline and isStale', () => {
    it('rolls over deadline under UCP 29a when deadline falls on Saturday/Sunday', () => {
      // 2026-09-19 (Sat) + 21 days = 2026-10-10 (Sat) -> rolled over to 2026-10-12 (Mon)
      expect(presentationDeadline('2026-09-19', 21)).toBe('2026-10-12');
      // If Monday is holiday -> 2026-10-13 (Tue)
      expect(presentationDeadline('2026-09-19', 21, ['2026-10-12'])).toBe('2026-10-13');
    });

    it('checks KST date boundary with todayKst string differences', () => {
      // Onboard 2026-09-20 + 21 days = 2026-10-11 (Sun) -> rolls over to 2026-10-12 (Mon)
      const res10 = isStale('2026-09-20', 21, '2026-10-10');
      const res11 = isStale('2026-09-20', 21, '2026-10-11');
      expect(res10?.isStale).toBe(false);
      expect(res10?.remainingDays).toBe(2);
      expect(res11?.isStale).toBe(false);
      expect(res11?.remainingDays).toBe(1);

      // On deadline day
      const res12 = isStale('2026-09-20', 21, '2026-10-12');
      expect(res12?.isStale).toBe(false);
      expect(res12?.remainingDays).toBe(0);

      // 1 day after deadline -> Stale
      const res13 = isStale('2026-09-20', 21, '2026-10-13');
      expect(res13?.isStale).toBe(true);
      expect(res13?.remainingDays).toBe(0);
    });

    it('returns null on invalid date strings', () => {
      expect(presentationDeadline('2026-02-30', 21)).toBeNull();
      expect(isStale('invalid', 21, '2026-10-10')).toBeNull();
    });
  });
});
