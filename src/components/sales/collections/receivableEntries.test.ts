import { describe, expect, it } from 'vitest';
import { toReceivableEntries } from './receivableEntries';

describe('PGR132 거래처 미수 원장 항목', () => {
  it('수주 목록 행의 total_amount_krw·order_date·document_no 를 읽는다', () => {
    const [entry] = toReceivableEntries([{ id: 'so-1', document_no: 'SO-1', order_date: '2026-11-02', total_amount_krw: '250000', status: 'APPROVED' }]);
    expect(entry).toEqual({ occurred_at: '2026-11-02', type: 'SALE', amount: 250000, ref_type: 'SALES_ORDER', ref_id: 'SO-1', balance: 250000 });
  });

  it('문서번호가 없으면 id 를 참조로 쓴다', () => {
    const [entry] = toReceivableEntries([{ id: 'so-2', order_date: '2026-11-03', total_amount_krw: '0' }]);
    expect(entry.ref_id).toBe('so-2');
    expect(entry.amount).toBe(0);
  });
});
