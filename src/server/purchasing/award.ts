import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { toKstDateString } from '@/lib/kst';
import { calculateLineAmounts } from './pricing';
import type { AwardRfqInput } from './types';

export async function awardRfq(
  client: PoolClient,
  companyId: string,
  memberId: string,
  rfqId: string,
  input: AwardRfqInput
): Promise<{
  purchase_order_id: string;
  rfq_id: string;
  quote_id: string;
  document_no: string;
  status: string;
}> {
  // 1. Lock RFQ
  const rfqRes = await client.query<{
    id: string;
    document_no: string;
    requisition_id: string | null;
    status: string;
    row_version: number;
  }>(
    `SELECT id, document_no, requisition_id, status, row_version
     FROM app.request_for_quote WHERE company_id = $1 AND id = $2 FOR UPDATE`,
    [companyId, rfqId]
  );
  if (rfqRes.rows.length === 0) throw new HttpError(404, 'RFQ_NOT_FOUND', '해당 RFQ를 찾을 수 없습니다');

  const rfq = rfqRes.rows[0];
  if (['CLOSED', 'CANCELLED'].includes(rfq.status)) {
    throw new HttpError(400, 'RFQ_ALREADY_CLOSED', '이미 마감되거나 취소된 RFQ입니다');
  }
  if (Number(rfq.row_version) !== Number(input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '동시 수정 충돌이 발생했습니다');
  }

  // 2. Lock quote
  const quoteRes = await client.query<{
    id: string;
    supplier_id: string;
    currency_code: string;
    status: string;
  }>(
    `SELECT id, supplier_id, currency_code, status
     FROM app.supplier_quote WHERE company_id = $1 AND id = $2 AND rfq_id = $3 FOR UPDATE`,
    [companyId, input.quote_id, rfqId]
  );
  if (quoteRes.rows.length === 0) throw new HttpError(404, 'QUOTE_NOT_FOUND', '해당 RFQ의 견적을 찾을 수 없습니다');

  const quote = quoteRes.rows[0];
  if (quote.status !== 'RECEIVED') {
    throw new HttpError(400, 'INVALID_QUOTE_STATUS', '접수(RECEIVED) 상태의 견적만 채택할 수 있습니다');
  }

  // 3. Resolve lines
  let linesToInsert: Array<{ item_id: string; quantity: string; unit_price: string; supply_amount_krw: string; tax_amount_krw: string }> = [];
  if (rfq.requisition_id) {
    const prLinesRes = await client.query<{ item_id: string; quantity: string; est_unit_price_krw: string | null }>(
      `SELECT item_id, quantity, est_unit_price_krw FROM app.purchase_requisition_line
       WHERE company_id = $1 AND requisition_id = $2 ORDER BY line_no ASC`,
      [companyId, rfq.requisition_id]
    );
    for (const prLine of prLinesRes.rows) {
      const unitPrice = prLine.est_unit_price_krw ? String(prLine.est_unit_price_krw) : '1000';
      const amounts = calculateLineAmounts(prLine.quantity, unitPrice);
      linesToInsert.push({
        item_id: prLine.item_id,
        quantity: prLine.quantity,
        unit_price: unitPrice,
        supply_amount_krw: amounts.supply_amount_krw,
        tax_amount_krw: amounts.tax_amount_krw,
      });
    }
  }

  if (linesToInsert.length === 0) {
    const itemRes = await client.query<{ id: string }>(`SELECT id FROM app.item WHERE company_id = $1 LIMIT 1`, [companyId]);
    const itemId = itemRes.rows[0]?.id;
    if (!itemId) throw new HttpError(400, 'NO_ITEMS_FOUND', '등록된 품목이 없습니다');
    const amounts = calculateLineAmounts(1, 10000);
    linesToInsert.push({ item_id: itemId, quantity: '1', unit_price: '10000', ...amounts });
  }

  let totalSupply = 0;
  let totalTax = 0;
  for (const line of linesToInsert) {
    totalSupply += Number(line.supply_amount_krw);
    totalTax += Number(line.tax_amount_krw);
  }

  const orderDate = input.order_date || toKstDateString(new Date());
  const docNoRes = await client.query<{ doc_no: string }>(`SELECT app.next_document_no('PO', null, $1::date) AS doc_no`, [orderDate]);
  const poDocNo = docNoRes.rows[0].doc_no;

  // 4. Create PO header & lines
  const poRes = await client.query<{ id: string; document_no: string }>(
    `INSERT INTO app.purchase_order
      (company_id, document_no, supplier_id, order_date, warehouse_id, currency_code,
       supply_amount_krw, tax_amount_krw, total_amount_krw, status, row_version, created_by, updated_by)
     VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, 'DRAFT', 1, $10, $10)
     RETURNING id, document_no`,
    [companyId, poDocNo, quote.supplier_id, orderDate, input.warehouse_id || null, quote.currency_code || 'KRW', totalSupply, totalTax, totalSupply + totalTax, memberId]
  );
  const po = poRes.rows[0];

  for (let i = 0; i < linesToInsert.length; i++) {
    const line = linesToInsert[i];
    await client.query(
      `INSERT INTO app.purchase_order_line
        (company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw, row_version, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $9)`,
      [companyId, po.id, i + 1, line.item_id, line.quantity, line.unit_price, line.supply_amount_krw, line.tax_amount_krw, memberId]
    );
  }

  // 5. Update RFQ & Quotes
  await client.query(
    `UPDATE app.request_for_quote SET status = 'CLOSED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3 WHERE company_id = $1 AND id = $2`,
    [companyId, rfqId, memberId]
  );
  await client.query(
    `UPDATE app.supplier_quote SET status = 'ACCEPTED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3 WHERE company_id = $1 AND id = $2`,
    [companyId, quote.id, memberId]
  );
  await client.query(
    `UPDATE app.supplier_quote SET status = 'REJECTED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3 WHERE company_id = $1 AND rfq_id = $2 AND id != $4`,
    [companyId, rfqId, memberId, quote.id]
  );

  return { purchase_order_id: po.id, rfq_id: rfqId, quote_id: quote.id, document_no: po.document_no, status: 'CLOSED' };
}
