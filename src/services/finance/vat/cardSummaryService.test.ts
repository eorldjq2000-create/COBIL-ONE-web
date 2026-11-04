import { describe, expect, it } from 'vitest';
import { summarizeCardPurchases } from './cardSummaryService';

describe('cardSummaryService', () => {
  function createMockDbWithCards(cardDocs: any[]) {
    const vatStore = new Map<string, any>();
    return {
      vatStore,
      db: {
        collection: (colPath: string) => {
          if (colPath.includes('CardTransactions')) {
            return {
              get: async () => ({
                docs: cardDocs.map((c) => ({
                  data: () => c,
                })),
              }),
            };
          }
          if (colPath.includes('VatTransactions')) {
            return {
              doc: (id: string) => ({
                set: async (data: any) => {
                  vatStore.set(id, data);
                },
              }),
            };
          }
          return { get: async () => ({ docs: [] }) };
        },
      },
    };
  }

  it('aggregates card purchases by organization and creates deterministic docIds', async () => {
    const cards = [
      {
        approved_at: '2026-10-15 14:00:00',
        amount: 110000,
        supply_value: 100000,
        tax_value: 10000,
        organization: '신한카드',
        cancel_status: 'NORMAL',
        deductibleStatus: 'DEDUCTIBLE',
      },
      {
        approved_at: '2026-11-20 09:30:00',
        amount: 220000,
        supply_value: 200000,
        tax_value: 20000,
        organization: '신한카드',
        cancel_status: 'NORMAL',
        deductibleStatus: 'DEDUCTIBLE',
      },
      {
        approved_at: '2026-12-05 18:00:00',
        amount: 55000,
        supply_value: 50000,
        tax_value: 5000,
        organization: '국민카드',
        cancel_status: 'NORMAL',
        deductibleStatus: 'DEDUCTIBLE',
      },
    ];

    const { db, vatStore } = createMockDbWithCards(cards);
    const res = await summarizeCardPurchases({
      db,
      company_code: 'COMP-A',
      quarter: '2026Q4',
    });

    expect(res.quarter).toBe('2026Q4');
    expect(res.cardSummaries.length).toBe(2);

    const shinhan = vatStore.get('card|2026Q4|신한카드');
    expect(shinhan).toBeDefined();
    expect(shinhan.supply).toBe(300000);
    expect(shinhan.vat).toBe(30000);
    expect(shinhan.totalAmount).toBe(330000);
    expect(shinhan.source).toBe('CARD');
    expect(shinhan.doc_type).toBe('CARD');
    expect(shinhan.kind).toBe('PURCHASE');
    expect(shinhan.tx_count).toBe(2);

    const kb = vatStore.get('card|2026Q4|국민카드');
    expect(kb).toBeDefined();
    expect(kb.supply).toBe(50000);
    expect(kb.vat).toBe(5000);
  });

  it('filters out non-deductible and cancelled card transactions', async () => {
    const cards = [
      {
        approved_at: '2026-10-10 10:00:00',
        amount: 100000,
        organization: '현대카드',
        cancel_status: 'CANCELLED', // Cancelled!
      },
      {
        approved_at: '2026-10-11 11:00:00',
        amount: 100000,
        organization: '현대카드',
        deductibleStatus: 'NON_DEDUCTIBLE', // Non-deductible!
      },
      {
        approved_at: '2026-10-12 12:00:00',
        amount: 55000,
        organization: '현대카드',
        cancel_status: 'NORMAL',
        deductibleStatus: 'DEDUCTIBLE',
      },
    ];

    const { db, vatStore } = createMockDbWithCards(cards);
    const res = await summarizeCardPurchases({
      db,
      company_code: 'COMP-A',
      quarter: '2026Q4',
    });

    expect(res.cardSummaries.length).toBe(1);
    const hyundai = vatStore.get('card|2026Q4|현대카드');
    expect(hyundai.tx_count).toBe(1);
    expect(hyundai.supply).toBe(50000);
    expect(hyundai.vat).toBe(5000);
  });

  it('respects KST quarter boundary for card transactions', async () => {
    const cards = [
      // 2026-09-30 15:00:00 UTC is 2026-10-01 00:00:00 KST -> Inside 2026Q4!
      {
        approved_at: '2026-09-30T15:00:00Z',
        amount: 110000,
        organization: '하나카드',
      },
      // 2026-12-31 15:00:00 UTC is 2027-01-01 00:00:00 KST -> Outside 2026Q4 (2027Q1)!
      {
        approved_at: '2026-12-31T15:00:00Z',
        amount: 110000,
        organization: '하나카드',
      },
    ];

    const { db, vatStore } = createMockDbWithCards(cards);
    await summarizeCardPurchases({
      db,
      company_code: 'COMP-A',
      quarter: '2026Q4',
    });

    const hana = vatStore.get('card|2026Q4|하나카드');
    expect(hana).toBeDefined();
    expect(hana.tx_count).toBe(1);
    expect(hana.supply).toBe(100000);
  });
});
