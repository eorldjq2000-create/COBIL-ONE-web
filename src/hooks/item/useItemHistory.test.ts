import { describe, expect, it, vi } from 'vitest';
import { toHistoryRows } from './useItemHistory';
import type { RawTransaction } from './useItemHistory';

describe('toHistoryRows', () => {
  it('입고(IN) 트랜잭션을 올바른 행 데이터(부호 +, 입고 라벨, KST 날짜)로 변환한다', () => {
    const rawTxs: RawTransaction[] = [
      {
        id: 'tx-1',
        type: 'IN',
        quantity: 10,
        previous_quantity: 5,
        new_quantity: 15,
        reason_code: 'RECEIPT',
        memo: '신규 입고 납품',
        manager_name: '홍길동',
        created_at: '2026-10-02T01:00:00.000Z', // KST 10:00
      },
    ];

    const rows = toHistoryRows(rawTxs);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.id).toBe('tx-1');
    expect(row.type).toBe('IN');
    expect(row.typeLabel).toBe('입고');
    expect(row.quantityDisplay).toBe('+10');
    expect(row.prevQuantity).toBe(5);
    expect(row.nextQuantity).toBe(15);
    expect(row.changeDisplay).toBe('5 → 15');
    expect(row.reasonCode).toBe('RECEIPT');
    expect(row.reasonLabel).toBe('입고');
    expect(row.memo).toBe('신규 입고 납품');
    expect(row.manager).toBe('홍길동');
    expect(row.date).toContain('2026-10-02');
    expect(row.date).toContain('10:00');
  });

  it('출고(OUT) 트랜잭션을 올바른 행 데이터(부호 -, 출고 라벨, prev_quantity 지원)로 변환한다', () => {
    const rawTxs: RawTransaction[] = [
      {
        id: 'tx-2',
        type: 'OUT',
        qty: 4,
        prev_quantity: 15,
        next_quantity: 11,
        reason_code: 'DAMAGE',
        memo: '창고 파손 폐기',
        user_name: '김철수',
        created_at: '2026-10-02T05:30:00.000Z', // KST 14:30
      },
    ];

    const rows = toHistoryRows(rawTxs);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.id).toBe('tx-2');
    expect(row.type).toBe('OUT');
    expect(row.typeLabel).toBe('출고');
    expect(row.quantityDisplay).toBe('-4');
    expect(row.prevQuantity).toBe(15);
    expect(row.nextQuantity).toBe(11);
    expect(row.changeDisplay).toBe('15 → 11');
    expect(row.reasonCode).toBe('DAMAGE');
    expect(row.reasonLabel).toBe('파손');
    expect(row.memo).toBe('창고 파손 폐기');
    expect(row.manager).toBe('김철수');
    expect(row.date).toContain('14:30');
  });

  it('사유 코드가 없거나 빈 트랜잭션도 안전하게 기본값(-)으로 처리한다', () => {
    const rawTxs: RawTransaction[] = [
      {
        id: 'tx-3',
        type: 'IN',
        quantity: 1,
      },
    ];

    const rows = toHistoryRows(rawTxs);
    expect(rows).toHaveLength(1);
    expect(rows[0].reasonCode).toBeNull();
    expect(rows[0].reasonLabel).toBe('-');
    expect(rows[0].memo).toBe('-');
    expect(rows[0].manager).toBe('-');
    expect(rows[0].changeDisplay).toBe('0 → 0');
  });

  it('배열이 아닌 입력이 들어오면 빈 배열을 반환한다', () => {
    expect(toHistoryRows(null as any)).toEqual([]);
    expect(toHistoryRows(undefined as any)).toEqual([]);
  });
});
