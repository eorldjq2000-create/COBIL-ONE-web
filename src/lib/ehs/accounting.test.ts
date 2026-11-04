import { describe, it, expect, vi } from 'vitest';
import { validateEhsAccountingDate } from './accounting';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

describe('validateEhsAccountingDate', () => {
  it('passes when dateStr is empty or undefined', async () => {
    const mockDb = {} as any;
    await expect(validateEhsAccountingDate(mockDb, 'COMP-1', undefined)).resolves.toBeUndefined();
    await expect(validateEhsAccountingDate(mockDb, 'COMP-1', '')).resolves.toBeUndefined();
  });

  it('throws AccountingMonthLockedError when month is locked', async () => {
    const mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({ locked: true }),
              }),
            }),
          }),
        }),
      }),
    };

    await expect(
      validateEhsAccountingDate(mockDb, 'COMP-1', '2026-10-15')
    ).rejects.toThrow(AccountingMonthLockedError);
  });

  it('passes when month is not locked', async () => {
    const mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({
                exists: false,
              }),
            }),
          }),
        }),
      }),
    };

    await expect(
      validateEhsAccountingDate(mockDb, 'COMP-1', '2026-11-15')
    ).resolves.toBeUndefined();
  });
});
