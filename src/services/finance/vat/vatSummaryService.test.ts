import { describe, expect, it } from 'vitest';
import { getVatQuarterSummary } from './vatSummaryService';

describe('vatSummaryService', () => {
  it('groups by source and calculates differences between EXCEL and POPBILL_HOMETAX', async () => {
    const vatDocs = [
      // Excel items
      {
        source: 'EXCEL',
        kind: 'SALES',
        period: '2026Q4',
        supply: 10000000,
        vat: 1000000,
      },
      {
        source: 'EXCEL',
        kind: 'PURCHASE',
        period: '2026Q4',
        supply: 6000000,
        vat: 600000,
      },
      // Popbill Hometax items
      {
        source: 'POPBILL_HOMETAX',
        kind: 'SALES',
        period: '2026Q4',
        supply: 10000000,
        vat: 1000000,
      },
      {
        source: 'POPBILL_HOMETAX',
        kind: 'PURCHASE',
        period: '2026Q4',
        supply: 5000000,
        vat: 500000,
      },
      // Card items
      {
        source: 'CARD',
        kind: 'PURCHASE',
        period: '2026Q4',
        supply: 1000000,
        vat: 100000,
      },
    ];

    const mockDb = {
      collection: () => ({
        where: () => ({
          get: async () => ({
            docs: vatDocs.map((d) => ({ data: () => d })),
          }),
        }),
      }),
    };

    const res = await getVatQuarterSummary({
      db: mockDb,
      company_code: 'COMP-1',
      quarter: '2026Q4',
    });

    expect(res.quarter).toBe('2026Q4');
    expect(res.bySource.EXCEL.salesSupply).toBe(10000000);
    expect(res.bySource.POPBILL_HOMETAX.purchaseSupply).toBe(5000000);
    expect(res.bySource.CARD.purchaseSupply).toBe(1000000);

    // Differences: Excel purchase (6M) - Hometax purchase (5M) = 1M
    expect(res.differences).toBeDefined();
    expect(res.differences?.purchaseSupplyDiff).toBe(1000000);
    expect(res.differences?.salesSupplyDiff).toBe(0);

    // Net vat payable: totalSalesVat (2M) - totalPurchaseVat (1.2M) = 800k
    expect(res.totals.salesVat).toBe(2000000);
    expect(res.totals.purchaseVat).toBe(1200000);
    expect(res.totals.netVatPayable).toBe(800000);
  });
});
