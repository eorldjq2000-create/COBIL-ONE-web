import type { TaxInvoice } from '@/hooks/tax-finance/types';

const DIRECTION_LABEL: Record<string, string> = { SALES: '매출', PURCHASE: '매입' };

// 범용 목록 /api/v2/r/tax-invoices 행(listColumns, src/server/resources/domains/quality_finance_tax.ts)을
// 부가세 화면·장부(vatLedgerRows.ts) 입력형으로 바꾼다. vat_direction 이 없는 옛 행은 '미분류'.
export function mapTaxInvoiceRow(r: Record<string, any>): TaxInvoice {
  const supply = Number(r.supply_amount_krw ?? 0);
  const tax = Number(r.tax_amount_krw ?? 0);
  return {
    ...r,
    id: String(r.id),
    type: DIRECTION_LABEL[String(r.vat_direction)] ?? '미분류',
    client: String(r.counterparty_company_name || ''),
    supply_amount: supply,
    tax_amount: tax,
    total_amount: supply + tax,
    date: String(r.issue_date || ''),
    created_at: String(r.issue_date || ''),
    app_no: String(r.approval_no || ''),
    status: String(r.status || ''),
  };
}
