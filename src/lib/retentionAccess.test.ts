import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isDocumentAccessible, canUserOverrideRetentionLock } from './retentionAccess';

describe('retentionAccess', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // System time fixed at 2026-08-19
    vi.setSystemTime(new Date('2026-08-19T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('isDocumentAccessible', () => {
    it('returns true if document is within 5 years free period', () => {
      // Document from 3 years ago (2023-08-19)
      const accessible = isDocumentAccessible({
        documentDate: '2023-08-19',
        extensionMonthsPurchased: 0,
      });
      expect(accessible).toBe(true);
    });

    it('returns true if document is exactly 5 years old', () => {
      // Document from 5 years ago (2021-08-19 12:00:00)
      const accessible = isDocumentAccessible({
        documentDate: '2021-08-19T12:00:00Z',
        extensionMonthsPurchased: 0,
      });
      expect(accessible).toBe(true);
    });

    it('returns false if document is older than 5 years and has no extensions', () => {
      // Document from 5 years and 1 day ago (2021-08-18)
      const accessible = isDocumentAccessible({
        documentDate: '2021-08-18',
        extensionMonthsPurchased: 0,
      });
      expect(accessible).toBe(false);
    });

    it('returns true if document is older than 5 years but has purchased extension months covering the gap', () => {
      // Document from 5 years and 3 months ago (2021-05-19), with 6 months extension
      const accessible = isDocumentAccessible({
        documentDate: '2021-05-19',
        extensionMonthsPurchased: 6,
      });
      expect(accessible).toBe(true);
    });

    it('returns false if purchased extension months are insufficient', () => {
      // Document from 5 years and 10 months ago (2020-10-19), with 6 months extension
      const accessible = isDocumentAccessible({
        documentDate: '2020-10-19',
        extensionMonthsPurchased: 6,
      });
      expect(accessible).toBe(false);
    });

    it('returns true unconditionally when isAdminOverride is true', () => {
      // Very old document (10 years ago)
      const accessible = isDocumentAccessible({
        documentDate: '2016-08-19',
        extensionMonthsPurchased: 0,
        isAdminOverride: true,
      });
      expect(accessible).toBe(true);
    });

    it('returns false for invalid date string', () => {
      const accessible = isDocumentAccessible({
        documentDate: 'invalid-date',
      });
      expect(accessible).toBe(false);
    });
  });

  describe('canUserOverrideRetentionLock', () => {
    it('returns true for master role', () => {
      expect(canUserOverrideRetentionLock({ role: 'master' })).toBe(true);
    });

    it('returns true for rank with weight >= 90 (이사, 대표)', () => {
      expect(canUserOverrideRetentionLock({ rank: '이사' })).toBe(true);
      expect(canUserOverrideRetentionLock({ rank: '대표' })).toBe(true);
    });

    it('returns false for rank with weight < 90 (부장, 차장 등)', () => {
      expect(canUserOverrideRetentionLock({ rank: '부장' })).toBe(false);
      expect(canUserOverrideRetentionLock({ rank: '과장' })).toBe(false);
      expect(canUserOverrideRetentionLock({ rank: '사원' })).toBe(false);
    });

    it('returns false for null or undefined user', () => {
      expect(canUserOverrideRetentionLock(null)).toBe(false);
      expect(canUserOverrideRetentionLock(undefined)).toBe(false);
    });
  });
});
