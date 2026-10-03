import { describe, it, expect } from 'vitest';
import { queryLedgerAging } from './ledgerAging';
import type { Firestore } from 'firebase-admin/firestore';

function createMockAgingDb(docs: Array<Record<string, unknown>>) {
  return {
    collection: () => ({
      doc: () => ({
        collection: () => ({
          get: async () => ({
            docs: docs.map(d => ({
              id: String(d.id),
              data: () => d,
            })),
          }),
        }),
      }),
    }),
  } as unknown as Firestore;
}

describe('ledgerAging service', () => {
  const cc = 'COMP_AGING';
  const today = '2026-10-03';

  it('구간 경계 및 KST 날짜: 발생일 경과 일수별로 정확한 버킷에 집계된다', async () => {
    const mockDb = createMockAgingDb([
      // c1: 0 days (CURRENT)
      { id: 'S1', client_id: 'c1', client_name: '고객1', type: 'SALE', amount: 10000, allocated_amount: 0, occurred_at: '2026-10-03' },
      // c1: 20 days (1_30)
      { id: 'S2', client_id: 'c1', client_name: '고객1', type: 'SALE', amount: 20000, allocated_amount: 0, occurred_at: '2026-09-13' },
      // c1: 45 days (31_60)
      { id: 'S3', client_id: 'c1', client_name: '고객1', type: 'SALE', amount: 30000, allocated_amount: 0, occurred_at: '2026-08-19' },
      // c1: 75 days (61_90)
      { id: 'S4', client_id: 'c1', client_name: '고객1', type: 'SALE', amount: 40000, allocated_amount: 0, occurred_at: '2026-07-20' },
      // c1: 100 days (OVER_90)
      { id: 'S5', client_id: 'c1', client_name: '고객1', type: 'SALE', amount: 50000, allocated_amount: 0, occurred_at: '2026-06-25' },
    ]);

    const res = await queryLedgerAging(mockDb, cc, 'AR', null, today);
    expect(res.clients.length).toBe(1);
    const c1 = res.clients[0];
    expect(c1.buckets.CURRENT).toBe(10000);
    expect(c1.buckets['1_30']).toBe(20000);
    expect(c1.buckets['31_60']).toBe(30000);
    expect(c1.buckets['61_90']).toBe(40000);
    expect(c1.buckets.OVER_90).toBe(50000);
    expect(c1.total_open_debit).toBe(150000);
    expect(c1.unapplied_credit).toBe(0);
  });

  it('미반제 대 항목 분리: 수금은 자동 상계되지 않고 unapplied_credit으로 분리 보존된다', async () => {
    const mockDb = createMockAgingDb([
      // 매출 100,000 (100일 경과 악성 채권)
      { id: 'S_OLD', client_id: 'c2', client_name: '고객2', type: 'SALE', amount: 100000, allocated_amount: 0, occurred_at: '2026-06-01' },
      // 수금 60,000 (미반제)
      { id: 'C_UNALLOC', client_id: 'c2', client_name: '고객2', type: 'COLLECTION', amount: -60000, allocated_amount: 0, occurred_at: '2026-10-01' },
    ]);

    const res = await queryLedgerAging(mockDb, cc, 'AR', 'c2', today);
    const c2 = res.clients[0];

    // 자동 상계되어 40,000으로 줄어들지 않고, OVER_90에 100,000이 그대로 유지됨!
    expect(c2.buckets.OVER_90).toBe(100000);
    expect(c2.total_open_debit).toBe(100000);
    expect(c2.unapplied_credit).toBe(60000);
    expect(c2.net_balance).toBe(40000);
  });

  it('부분 반제 반영: allocated_amount가 있는 항목은 남은 잔여액만 연령에 반영된다', async () => {
    const mockDb = createMockAgingDb([
      {
        id: 'S_PARTIAL', client_id: 'c3', client_name: '고객3', type: 'SALE',
        amount: 80000, allocated_amount: 50000, occurred_at: '2026-09-20', // 13 days -> 1_30
      },
    ]);

    const res = await queryLedgerAging(mockDb, cc, 'AR', 'c3', today);
    const c3 = res.clients[0];
    expect(c3.buckets['1_30']).toBe(30000); // 80,000 - 50,000
    expect(c3.total_open_debit).toBe(30000);
  });
});
