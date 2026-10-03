import { describe, it, expect } from 'vitest';
import { suggestLedgerAllocations } from './ledgerSuggest';
import type { Firestore } from 'firebase-admin/firestore';

function createMockSuggestDb(docs: Array<Record<string, unknown>>) {
  return {
    collection: () => ({
      doc: () => ({
        collection: () => ({
          where: () => ({
            get: async () => ({
              docs: docs.map(d => ({
                id: String(d.id),
                data: () => d,
              })),
            }),
          }),
        }),
      }),
    }),
  } as unknown as Firestore;
}

describe('ledgerSuggest service', () => {
  it('우선순위 1: AP에서 po_id 일치 건을 우선 매칭한다', async () => {
    const mockDb = createMockSuggestDb([
      {
        id: 'PUR_1', supplier_id: 's1', type: 'PURCHASE', amount: 50000,
        allocated_amount: 0, po_id: 'PO_A', occurred_at: '2026-09-01', account_code: '251',
      },
      {
        id: 'PUR_2', supplier_id: 's1', type: 'PURCHASE', amount: 50000,
        allocated_amount: 0, po_id: 'PO_B', occurred_at: '2026-09-02', account_code: '251',
      },
      {
        id: 'PAY_B', supplier_id: 's1', type: 'PAYMENT', amount: -50000,
        allocated_amount: 0, po_id: 'PO_B', occurred_at: '2026-09-03', account_code: '251',
      },
    ]);

    const res = await suggestLedgerAllocations(mockDb, 'COMP_1', 'AP', 's1');
    expect(res.pairs.length).toBe(1);
    expect(res.pairs[0].debit_ref).toBe('PUR_2');
    expect(res.pairs[0].credit_ref).toBe('PAY_B');
    expect(res.pairs[0].rule).toBe('PO_MATCH');
    expect(res.uncoveredDebit).toBe(50000);
    expect(res.unappliedCredit).toBe(0);
  });

  it('우선순위 2: 금액 정확 일치 단건을 우선 매칭한다', async () => {
    const mockDb = createMockSuggestDb([
      {
        id: 'SALE_1', client_id: 'c1', type: 'SALE', amount: 30000,
        allocated_amount: 0, occurred_at: '2026-09-01', account_code: '108',
      },
      {
        id: 'SALE_2', client_id: 'c1', type: 'SALE', amount: 70000,
        allocated_amount: 0, occurred_at: '2026-09-02', account_code: '108',
      },
      {
        id: 'COL_EXACT', client_id: 'c1', type: 'COLLECTION', amount: -70000,
        allocated_amount: 0, occurred_at: '2026-09-03', account_code: '108',
      },
    ]);

    const res = await suggestLedgerAllocations(mockDb, 'COMP_1', 'AR', 'c1');
    expect(res.pairs.length).toBe(1);
    expect(res.pairs[0].debit_ref).toBe('SALE_2');
    expect(res.pairs[0].credit_ref).toBe('COL_EXACT');
    expect(res.pairs[0].rule).toBe('EXACT_AMOUNT');
    expect(res.pairs[0].amount).toBe(70000);
  });

  it('우선순위 3 및 부분 덮기: FIFO로 순차 매칭되며 남는 수금은 unappliedCredit이 된다', async () => {
    const mockDb = createMockSuggestDb([
      {
        id: 'SALE_A', client_id: 'c1', type: 'SALE', amount: 40000,
        allocated_amount: 0, occurred_at: '2026-09-01', account_code: '108',
      },
      {
        id: 'SALE_B', client_id: 'c1', type: 'SALE', amount: 50000,
        allocated_amount: 0, occurred_at: '2026-09-05', account_code: '108',
      },
      {
        id: 'COL_LARGE', client_id: 'c1', type: 'COLLECTION', amount: -100000,
        allocated_amount: 0, occurred_at: '2026-09-10', account_code: '108',
      },
    ]);

    const res = await suggestLedgerAllocations(mockDb, 'COMP_1', 'AR', 'c1');
    expect(res.pairs.length).toBe(2);
    expect(res.pairs[0].debit_ref).toBe('SALE_A');
    expect(res.pairs[0].amount).toBe(40000);
    expect(res.pairs[0].rule).toBe('FIFO');

    expect(res.pairs[1].debit_ref).toBe('SALE_B');
    expect(res.pairs[1].amount).toBe(50000);
    expect(res.pairs[1].rule).toBe('FIFO');

    expect(res.totalSuggestedAmount).toBe(90000);
    expect(res.unappliedCredit).toBe(10000);
    expect(res.uncoveredDebit).toBe(0);
  });

  it('계정 분리: AP 251과 253은 서로 매칭되지 않는다', async () => {
    const mockDb = createMockSuggestDb([
      {
        id: 'PUR_251', supplier_id: 's1', type: 'PURCHASE', amount: 50000,
        allocated_amount: 0, occurred_at: '2026-09-01', account_code: '251',
      },
      {
        id: 'PAY_253', supplier_id: 's1', type: 'PAYMENT', amount: -50000,
        allocated_amount: 0, occurred_at: '2026-09-02', account_code: '253',
      },
    ]);

    const res = await suggestLedgerAllocations(mockDb, 'COMP_1', 'AP', 's1');
    expect(res.pairs.length).toBe(0);
    expect(res.uncoveredDebit).toBe(50000);
    expect(res.unappliedCredit).toBe(50000);
  });
});
