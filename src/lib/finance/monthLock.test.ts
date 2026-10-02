import { describe, expect, it, vi } from 'vitest';
import {
  AccountingMonthFormatError,
  AccountingMonthLockedError,
  assertMonthOpen,
  extractYearMonth,
} from './monthLock';

describe('monthLock', () => {
  describe('extractYearMonth', () => {
    it('extracts YYYY-MM from YYYY-MM-DD', () => {
      expect(extractYearMonth('2026-08-15')).toBe('2026-08');
    });

    it('extracts YYYY-MM from YYYY-MM', () => {
      expect(extractYearMonth('2026-08')).toBe('2026-08');
    });

    it('throws AccountingMonthFormatError for invalid date format', () => {
      expect(() => extractYearMonth('invalid-date')).toThrow(AccountingMonthFormatError);
      expect(() => extractYearMonth('')).toThrow(AccountingMonthFormatError);
      expect(() => extractYearMonth('2026-13-01')).toThrow(AccountingMonthFormatError);
    });
  });

  describe('assertMonthOpen', () => {
    const makeMockDb = (mockGet: () => Promise<unknown>) => ({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: mockGet,
            })),
          })),
        })),
      })),
    });

    it('passes when month is not locked (locked: false)', async () => {
      const mockDb = makeMockDb(async () => ({
        exists: true,
        data: () => ({ locked: false }),
      }));
      await expect(
        assertMonthOpen(mockDb, 'COMP-A', '2026-08-15')
      ).resolves.toBeUndefined();
    });

    it('passes when lock document does not exist', async () => {
      const mockDb = makeMockDb(async () => ({
        exists: false,
        data: () => null,
      }));
      await expect(
        assertMonthOpen(mockDb, 'COMP-A', '2026-08')
      ).resolves.toBeUndefined();
    });

    it('throws AccountingMonthLockedError with status 409 when month is locked', async () => {
      const mockDb = makeMockDb(async () => ({
        exists: true,
        data: () => ({ locked: true }),
      }));

      await expect(
        assertMonthOpen(mockDb, 'COMP-A', '2026-08-15')
      ).rejects.toThrow(AccountingMonthLockedError);

      try {
        await assertMonthOpen(mockDb, 'COMP-A', '2026-08');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(AccountingMonthLockedError);
        const lockedErr = err as AccountingMonthLockedError;
        expect(lockedErr.status).toBe(409);
        expect(lockedErr.code).toBe('ACCOUNTING_MONTH_LOCKED');
        expect(lockedErr.month).toBe('2026-08');
        expect(lockedErr.message).toBe('2026-08은 회계 마감된 달입니다');
      }
    });

    it('uses transaction when tx is provided', async () => {
      const mockTx = {
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ locked: true }),
        }),
      };
      const mockDb = makeMockDb(async () => ({ exists: false }));

      await expect(
        assertMonthOpen(mockDb, 'COMP-A', '2026-08-10', mockTx)
      ).rejects.toThrow(AccountingMonthLockedError);

      expect(mockTx.get).toHaveBeenCalledTimes(1);
    });

    it('throws when read error occurs (fail-closed, never fail-open)', async () => {
      const readError = new Error('Firestore connection failed');
      const mockDb = makeMockDb(async () => {
        throw readError;
      });

      await expect(
        assertMonthOpen(mockDb, 'COMP-A', '2026-08-15')
      ).rejects.toThrow('Firestore connection failed');
    });

    it('throws format error when date format is invalid', async () => {
      const mockDb = makeMockDb(async () => ({ exists: false }));
      await expect(
        assertMonthOpen(mockDb, 'COMP-A', 'bad-date')
      ).rejects.toThrow(AccountingMonthFormatError);
    });
  });
});
