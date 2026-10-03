import { describe, it, expect, beforeEach } from 'vitest';
import {
  queryLedgerSummary,
  queryLedgerDetail,
} from './ledgerQuery';
import type { Firestore } from 'firebase-admin/firestore';

function createMockFirestore(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(initialDocs)) store.set(k, { ...v });

  return {
    _store: store,
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          get: async () => {
            const prefix = `${col}/${docId}/${subCol}/`;
            const docs = Array.from(store.entries())
              .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
              .map(([k, val]) => ({ id: k.slice(prefix.length), data: () => ({ ...val }) }));
            return { empty: docs.length === 0, docs };
          },
          where: (f: string, op: string, val: unknown) => ({
            get: async () => {
              const prefix = `${col}/${docId}/${subCol}/`;
              const docs = Array.from(store.entries())
                .filter(([k, d]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/') && d[f] === val)
                .map(([k, val]) => ({ id: k.slice(prefix.length), data: () => ({ ...val }) }));
              return { empty: docs.length === 0, docs };
            },
          }),
        }),
      }),
    }),
  };
}

describe('ledgerQuery service', () => {
  const cc = 'COMP_LEDGER_TEST';
  const clientId = 'client_100';

  it('AR 원장 부호 및 openingBalance 검증 (앞 페이지 합과 일치)', async () => {
    const mockDb = createMockFirestore({
      [`Companies/${cc}/clientReceivables/doc_1`]: {
        client_id: clientId, client_name: '고객사A', type: 'SALE', amount: 100000,
        allocated_amount: 30000, occurred_at: '2026-10-01', created_at: '2026-10-01T01:00:00Z',
      },
      [`Companies/${cc}/clientReceivables/doc_2`]: {
        client_id: clientId, client_name: '고객사A', type: 'COLLECTION', amount: 30000,
        allocated_amount: 30000, occurred_at: '2026-10-02', created_at: '2026-10-02T01:00:00Z',
      },
      [`Companies/${cc}/clientReceivables/doc_3`]: {
        client_id: clientId, client_name: '고객사A', type: 'RETURN', amount: 10000,
        allocated_amount: 0, occurred_at: '2026-10-03', created_at: '2026-10-03T01:00:00Z',
      },
      [`Companies/${cc}/clientReceivables/doc_4`]: {
        client_id: clientId, client_name: '고객사A', type: 'SALE', amount: 50000,
        allocated_amount: 0, occurred_at: '2026-10-04', created_at: '2026-10-04T01:00:00Z',
      },
    });

    // 1. 요약 테스트: 부호 검증 (SALE +, COLLECTION -, RETURN -)
    const summary = await queryLedgerSummary(mockDb as unknown as Firestore, cc, 'AR');
    expect(summary.length).toBe(1);
    expect(summary[0].balance).toBe(100000 - 30000 - 10000 + 50000); // 110,000
    expect(summary[0].openAmount).toBe((100000 - 30000) + 50000); // 120,000
    expect(summary[0].unappliedCredit).toBe(10000); // 10,000 (RETURN 10000 - allocated 0)

    // 2. 상세 페이지 1 (limit 2)
    const p1 = await queryLedgerDetail(mockDb as unknown as Firestore, cc, 'AR', clientId, { limit: 2 });
    expect(p1.items.length).toBe(2);
    expect(p1.openingBalance).toBe(0);
    expect(p1.items[0].amount).toBe(100000); // SALE +
    expect(p1.items[0].cumulative_balance).toBe(100000);
    expect(p1.items[1].amount).toBe(-30000); // COLLECTION -
    expect(p1.items[1].cumulative_balance).toBe(70000);
    expect(p1.has_more).toBe(true);

    const sumPage1 = p1.items.reduce((s, it) => s + it.amount, 0); // 70,000

    // 3. 상세 페이지 2 (cursor = p1.next_cursor)
    const p2 = await queryLedgerDetail(mockDb as unknown as Firestore, cc, 'AR', clientId, {
      cursor: p1.next_cursor!, limit: 2,
    });
    expect(p2.items.length).toBe(2);
    // 핵심 단언: openingBalance 가 앞 페이지 합과 일치!
    expect(p2.openingBalance).toBe(sumPage1);
    expect(p2.items[0].amount).toBe(-10000); // RETURN -
    expect(p2.items[0].cumulative_balance).toBe(sumPage1 - 10000); // 60,000
    expect(p2.items[1].amount).toBe(50000); // SALE +
    expect(p2.items[1].cumulative_balance).toBe(sumPage1 - 10000 + 50000); // 110,000
    expect(p2.has_more).toBe(false);
  });

  it('AP 원장 부호 및 openingBalance 검증 (앞 페이지 합과 일치)', async () => {
    const supplierId = 'supp_200';
    const mockDb = createMockFirestore({
      [`Companies/${cc}/supplierPayables/doc_1`]: {
        supplier_id: supplierId, supplier_name: '공급사B', type: 'PURCHASE', amount: 200000,
        allocated_amount: 50000, occurred_at: '2026-10-01', created_at: '2026-10-01T01:00:00Z',
      },
      [`Companies/${cc}/supplierPayables/doc_2`]: {
        supplier_id: supplierId, supplier_name: '공급사B', type: 'PAYMENT', amount: -50000,
        allocated_amount: 50000, occurred_at: '2026-10-02', created_at: '2026-10-02T01:00:00Z',
      },
      [`Companies/${cc}/supplierPayables/doc_3`]: {
        supplier_id: supplierId, supplier_name: '공급사B', type: 'RETURN', amount: -20000,
        allocated_amount: 0, occurred_at: '2026-10-03', created_at: '2026-10-03T01:00:00Z',
      },
    });

    const summary = await queryLedgerSummary(mockDb as unknown as Firestore, cc, 'AP');
    expect(summary.length).toBe(1);
    expect(summary[0].balance).toBe(200000 - 50000 - 20000); // 130,000

    const p1 = await queryLedgerDetail(mockDb as unknown as Firestore, cc, 'AP', supplierId, { limit: 1 });
    expect(p1.items.length).toBe(1);
    expect(p1.openingBalance).toBe(0);
    expect(p1.items[0].amount).toBe(200000); // PURCHASE +
    expect(p1.items[0].cumulative_balance).toBe(200000);

    const sumPage1 = p1.items[0].amount; // 200,000

    const p2 = await queryLedgerDetail(mockDb as unknown as Firestore, cc, 'AP', supplierId, {
      cursor: p1.next_cursor!, limit: 2,
    });
    expect(p2.items.length).toBe(2);
    // openingBalance 가 앞 페이지 합과 일치!
    expect(p2.openingBalance).toBe(sumPage1);
    expect(p2.items[0].amount).toBe(-50000); // PAYMENT -
    expect(p2.items[0].cumulative_balance).toBe(sumPage1 - 50000); // 150,000
    expect(p2.items[1].amount).toBe(-20000); // RETURN -
    expect(p2.items[1].cumulative_balance).toBe(sumPage1 - 50000 - 20000); // 130,000
  });
});
