import { describe, it, expect, vi } from 'vitest';
import { usageMonthlyRef, buildMonthlyReserveUpdates, writeUsageExtras } from './usageMonthly';

describe('usageMonthly service', () => {
  it('constructs correct document reference', () => {
    const docMock = vi.fn();
    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          collection: (subCol: string) => ({
            doc: docMock,
          }),
        }),
      }),
    };
    usageMonthlyRef(mockDb, 'COMPANY_A', '202610');
    expect(docMock).toHaveBeenCalledWith('202610');
  });

  it('builds monthly reserve updates with increments and included_at_month', () => {
    const updates = buildMonthlyReserveUpdates(
      'waybill_issue',
      {
        mode: 'COIN',
        units: 2,
        includedUnits: 1,
        chargedUnits: 1,
        coins: 5,
        includedAtMonth: 100,
      },
      undefined
    );

    expect(updates['waybill_issue.count']).toBeDefined();
    expect(updates['waybill_issue.included_used']).toBeDefined();
    expect(updates['waybill_issue.charged_units']).toBeDefined();
    expect(updates['waybill_issue.coins']).toBeDefined();
    expect(updates['waybill_issue.included_at_month']).toBe(100);
  });

  it('omits included_at_month when already recorded', () => {
    const updates = buildMonthlyReserveUpdates(
      'waybill_issue',
      {
        mode: 'COIN',
        units: 1,
        includedUnits: 0,
        chargedUnits: 1,
        coins: 5,
        includedAtMonth: 100,
      },
      100
    );
    expect(updates['waybill_issue.included_at_month']).toBeUndefined();
  });

  it('writes allowed extras via writeUsageExtras', () => {
    const setMock = vi.fn();
    const mockDb = {
      collection: () => ({
        doc: () => ({
          collection: () => ({
            doc: () => ({ set: setMock }),
          }),
        }),
      }),
    };
    const mockTx = { set: setMock };

    writeUsageExtras(
      mockTx,
      mockDb,
      { cc: 'C1', feature: 'waybill_issue', month: '202610' },
      { succeeded: 1, failed: 2 }
    );

    expect(setMock).toHaveBeenCalledTimes(1);
    const updates = setMock.mock.calls[0][1];
    expect(updates['waybill_issue.succeeded']).toBeDefined();
    expect(updates['waybill_issue.failed']).toBeDefined();
  });

  it('throws USAGE_EXTRA_INVALID for disallowed extras', () => {
    const mockTx = { set: vi.fn() };
    const mockDb = {};

    expect(() => {
      writeUsageExtras(
        mockTx,
        mockDb,
        { cc: 'C1', feature: 'doc_ai', month: '202610' },
        { invalid_extra: 1 }
      );
    }).toThrow('USAGE_EXTRA_INVALID');
  });
});
