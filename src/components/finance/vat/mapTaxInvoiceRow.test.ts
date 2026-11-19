import { describe, expect, it } from 'vitest';
import { mapTaxInvoiceRow } from './mapTaxInvoiceRow';
import { buildVatLedger } from './vatLedgerRows';

const sales = { id: 'ti-1', document_no: 'TI-1', supplier_party_id: 'p-me', customer_party_id: 'p-c', issue_date: '2026-10-15', supply_amount_krw: '100000', tax_amount_krw: '10000', status: 'ISSUED', approval_no: 'A-1', vat_direction: 'SALES', counterparty_company_name: '가나상사' };

describe('PGR132 세금계산서 목록 행 변환', () => {
  it('매출 행은 구분·거래처·합계·날짜·승인번호를 채운다', () => {
    const row = mapTaxInvoiceRow(sales);
    expect(row.type).toBe('매출');
    expect(row.client).toBe('가나상사');
    expect(row.supply_amount).toBe(100000);
    expect(row.tax_amount).toBe(10000);
    expect(row.total_amount).toBe(110000);
    expect(row.date).toBe('2026-10-15');
    expect(row.app_no).toBe('A-1');
  });

  it('매입·미분류를 구분한다', () => {
    expect(mapTaxInvoiceRow({ ...sales, vat_direction: 'PURCHASE' }).type).toBe('매입');
    expect(mapTaxInvoiceRow({ ...sales, vat_direction: null }).type).toBe('미분류');
  });

  it('변환한 행이 부가세 장부의 매출·매입 칸에 들어간다', () => {
    const purchase = { ...sales, id: 'ti-2', vat_direction: 'PURCHASE', supply_amount_krw: '30000', tax_amount_krw: '3000' };
    const ledger = buildVatLedger([mapTaxInvoiceRow(sales), mapTaxInvoiceRow(purchase)], { from: '2026-10-01', to: '2026-12-31' });
    expect(ledger.sales.rows).toHaveLength(1);
    expect(ledger.purchases.rows).toHaveLength(1);
    expect(ledger.overallTotals.netVatPayable).toBe(7000);
  });
});
