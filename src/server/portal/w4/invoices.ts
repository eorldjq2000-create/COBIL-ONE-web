import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalInvoiceDto, PortalInvoiceLineDto, PortalSessionContext } from './types';
import { parsePaginationParams } from './queries';

export async function listPortalInvoices(
  client: PoolClient,
  session: PortalSessionContext,
  params: Record<string, any>
): Promise<{ rows: PortalInvoiceDto[]; total: number }> {
  const { limit, offset } = parsePaginationParams(params);
  const rowsRes = await client.query(
    `SELECT id, document_no, supplier_party_id, customer_party_id,
            issue_date, supply_amount_krw, tax_amount_krw, status, approval_no
     FROM app.tax_invoice
     WHERE company_id = $1 AND (customer_party_id = $2 OR supplier_party_id = $2)
     ORDER BY issue_date DESC
     LIMIT $3 OFFSET $4`,
    [session.companyId, session.partyId, limit, offset]
  );

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM app.tax_invoice
     WHERE company_id = $1 AND (customer_party_id = $2 OR supplier_party_id = $2)`,
    [session.companyId, session.partyId]
  );

  return {
    rows: rowsRes.rows,
    total: countRes.rows[0]?.count || 0,
  };
}

export async function getPortalInvoiceById(
  client: PoolClient,
  session: PortalSessionContext,
  invoiceId: string
): Promise<PortalInvoiceDto> {
  const result = await client.query(
    `SELECT id, document_no, supplier_party_id, customer_party_id,
            issue_date, supply_amount_krw, tax_amount_krw, status, approval_no
     FROM app.tax_invoice
     WHERE company_id = $1
       AND (customer_party_id = $2 OR supplier_party_id = $2)
       AND id = $3`,
    [session.companyId, session.partyId, invoiceId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '세금계산서를 찾을 수 없습니다');
  }

  const invoice = result.rows[0];
  const linesRes = await client.query(
    `SELECT id, line_no, description, quantity, unit_price_krw,
            supply_amount_krw, tax_amount_krw
     FROM app.tax_invoice_line
     WHERE tax_invoice_id = $1
     ORDER BY line_no ASC`,
    [invoice.id]
  );

  invoice.lines = linesRes.rows as PortalInvoiceLineDto[];
  return invoice;
}
