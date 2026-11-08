import { describe, it, expect } from 'vitest';
import { toOrderCard, toPoCard, newestFirst, SHIPPABLE_ORDER_STATUSES, RECEIVABLE_PO_STATUSES } from './pipelineMappers';

describe('pipelineMappers', () => {
  it('수주 카드: 남은 수량 있는 품목만 접어서 첫 품목 + 외 n건', () => {
    const c = toOrderCard('so1', {
      order_number: 'SO-1', client_name: '가나상사', status: 'PARTIALLY_FULFILLED',
      items: [
        { item_name: '완료품', quantity: 5, shipped_qty: 5 },
        { item_name: 'A', quantity: 10, shipped_qty: 4 },
        { item_name: 'B', remaining_qty: 3, quantity: 99 },
      ],
    });
    expect(c.first_item_name).toBe('A');
    expect(c.extra_item_count).toBe(1);
    expect(c.remaining_qty).toBe(9);
    expect(c.order_no).toBe('SO-1');
  });

  it('수주 카드: 품목 없음·이상값에도 깨지지 않음', () => {
    const c = toOrderCard('so2', { items: [{ item_name: 'X', qty: 'abc' }] });
    expect(c.remaining_qty).toBe(0);
    expect(c.first_item_name).toBe('X');
    expect(toOrderCard('so3', {}).first_item_name).toBe('-');
    expect(toOrderCard('so3', {}).order_no).toBe('so3');
    expect(toOrderCard('so3', {}).remaining_qty).toBeNull();
  });

  it('발주 카드: po_number·공급사·예정일', () => {
    const c = toPoCard('po1', { po_number: 'PO-7', vendor_name: '다라', request_date: '2026-10-10', total_amount_krw: '1200' });
    expect(c).toMatchObject({ po_no: 'PO-7', supplier_name: '다라', expected_date: '2026-10-10', total_amount_krw: '1200' });
  });

  it('최신순 정렬(Timestamp·문자열 혼용)', () => {
    const list = newestFirst([
      toPoCard('a', { created_at: '2026-10-01T00:00:00Z' }),
      toPoCard('b', { created_at: { toMillis: () => Date.parse('2026-10-05T00:00:00Z') } }),
      toPoCard('c', {}),
    ]);
    expect(list.map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });

  it('상태 기준: 승인 전 수주·옛 가짜 상태 미포함', () => {
    expect(SHIPPABLE_ORDER_STATUSES).not.toContain('PENDING');
    expect(SHIPPABLE_ORDER_STATUSES).not.toContain('CONFIRMED');
    expect(SHIPPABLE_ORDER_STATUSES).toEqual(['APPROVED', 'PARTIALLY_FULFILLED']);
    expect(RECEIVABLE_PO_STATUSES).toEqual(['ISSUED', 'PARTIALLY_RECEIVED']);
  });
});
