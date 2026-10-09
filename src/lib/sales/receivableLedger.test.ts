import { describe, expect, it } from 'vitest';
import {
  summarizeReceivables,
  buildClientLedger,
  ledgerBalance,
  type ReceivableRecord,
} from './receivableLedger';

describe('receivableLedger - pure calculation tests', () => {
  it('빈 입력([])에 대해 빈 배열 또는 0을 반환한다', () => {
    expect(summarizeReceivables([])).toEqual([]);
    expect(buildClientLedger([], 'client-any')).toEqual([]);
    expect(ledgerBalance([])).toBe(0);
    expect(ledgerBalance([], 'client-any')).toBe(0);
  });

  it('부호 규칙: SALE 양수/음수, COLLECTION 양수/음수, RETURN 양수/음수를 올바르게 처리한다', () => {
    const docs: ReceivableRecord[] = [
      { id: 's1', type: 'SALE', client_id: 'c1', client_name: '고객1', amount: 1000 },
      { id: 's2', type: 'SALE', client_id: 'c1', client_name: '고객1', amount: -500 },
      { id: 'c1', type: 'COLLECTION', client_id: 'c1', client_name: '고객1', amount: -300 },
      { id: 'c2', type: 'COLLECTION', client_id: 'c1', client_name: '고객1', amount: 200 },
      { id: 'r1', type: 'RETURN', client_id: 'c1', client_name: '고객1', amount: 150 },
      { id: 'r2', type: 'RETURN', client_id: 'c1', client_name: '고객1', amount: -100 },
    ];

    const summary = summarizeReceivables(docs);
    expect(summary).toHaveLength(1);
    expect(summary[0].totalSales).toBe(1500); // 1000 + 500
    expect(summary[0].totalCollected).toBe(500); // 300 + 200
    expect(summary[0].totalReturned).toBe(250); // 150 + 100
    expect(summary[0].receivable).toBe(750); // 1500 - 500 - 250
    expect(ledgerBalance(summary[0] ? docs : [], 'c1')).toBe(750);
  });

  it('그룹 키: client_id 유무 및 이름 폴백, 공백 트림, "기타" 처리가 정상 동작한다', () => {
    const docs: ReceivableRecord[] = [
      { id: 'd1', type: 'SALE', client_id: '  id-1  ', client_name: '기타', amount: 1000 },
      { id: 'd2', type: 'SALE', client_id: 'id-1', client_name: '실제이름', amount: 500 },
      { id: 'd3', type: 'SALE', client_id: null, client_name: '  이름거래처  ', amount: 2000 },
      { id: 'd4', type: 'SALE', client_id: undefined, client: '이름거래처', amount: 1000 },
      { id: 'd5', type: 'SALE', client_id: null, client_name: null, client: null, amount: 700 },
    ];

    const summary = summarizeReceivables(docs);
    // 내림차순 정렬: 이름거래처(3000) > id-1(1500) > 기타(700)
    expect(summary).toHaveLength(3);
    expect(summary[0]).toMatchObject({ client_id: null, client_name: '이름거래처', receivable: 3000 });
    expect(summary[1]).toMatchObject({ client_id: 'id-1', client_name: '실제이름', receivable: 1500 });
    expect(summary[2]).toMatchObject({ client_id: null, client_name: '기타', receivable: 700 });
  });

  it('날짜 동률 정렬 및 누적 잔액(runningBalance) 계산이 정확하다', () => {
    const docs: ReceivableRecord[] = [
      { id: 'doc-z', type: 'SALE', client_id: 'c1', amount: 10000, occurred_at: '2026-09-01' },
      { id: 'doc-b', type: 'COLLECTION', client_id: 'c1', amount: -2000, occurred_at: '2026-09-01' },
      { id: 'doc-a', type: 'COLLECTION', client_id: 'c1', amount: -3000, occurred_at: '2026-09-01' },
      { id: 'doc-c', type: 'RETURN', client_id: 'c1', amount: 1000, occurred_at: '2026-09-02' },
    ];

    // occurred_at 동일('2026-09-01')할 때 id 오름차순: doc-a, doc-b, doc-z
    const ledger = buildClientLedger(docs, 'c1');
    expect(ledger).toHaveLength(4);

    expect(ledger[0]).toMatchObject({ ref_id: 'doc-a', amount: -3000, balance: -3000 });
    expect(ledger[1]).toMatchObject({ ref_id: 'doc-b', amount: -2000, balance: -5000 });
    expect(ledger[2]).toMatchObject({ ref_id: 'doc-z', amount: 10000, balance: 5000 });
    expect(ledger[3]).toMatchObject({ ref_id: 'doc-c', amount: -1000, balance: 4000 });

    expect(ledgerBalance(ledger)).toBe(4000);
    expect(ledgerBalance(docs, 'id:c1')).toBe(4000);
    expect(ledgerBalance(docs)).toBe(4000);
  });

  it('limit 옵션 지정 시 원장의 마지막 N개 항목만 반환한다', () => {
    const docs: ReceivableRecord[] = [
      { id: '1', type: 'SALE', client_id: 'c1', amount: 100, occurred_at: '2026-09-01' },
      { id: '2', type: 'SALE', client_id: 'c1', amount: 200, occurred_at: '2026-09-02' },
      { id: '3', type: 'SALE', client_id: 'c1', amount: 300, occurred_at: '2026-09-03' },
    ];
    const limited = buildClientLedger(docs, 'c1', 2);
    expect(limited).toHaveLength(2);
    expect(limited[0].ref_id).toBe('2');
    expect(limited[1].ref_id).toBe('3');
    expect(limited[1].balance).toBe(600);
  });
});
