import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import { nextDocumentNo } from '../db/documentNo';
import { todayKst } from '../time/kstDate';
import type { ConvertQuotationInput } from './types';
import { validateParty, checkPartyCredit } from './pricing';

export async function convertQuotationToOrder(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  quotationId: string,
  input: ConvertQuotationInput
) {
  // 동시 전환 방어: FOR UPDATE 잠금 및 상태 원자 갱신
  const quoteRes = await client.query(
    `SELECT * FROM app.sales_quotation
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [quotationId, companyId]
  );

  if (quoteRes.rowCount === 0) {
    throw new HttpError(404, 'QUOTATION_NOT_FOUND', '견적을 찾을 수 없습니다');
  }

  const quote = quoteRes.rows[0];
  if (!['DRAFT', 'SENT'].includes(quote.status)) {
    throw new HttpError(409, 'ALREADY_CONVERTED', '이미 수주로 전환되었거나 유효하지 않은 견적 상태입니다');
  }

  const updateRes = await client.query(
    `UPDATE app.sales_quotation
     SET status = 'ACCEPTED', updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $2 AND status IN ('DRAFT', 'SENT')
     RETURNING id`,
    [quotationId, companyId]
  );

  if (updateRes.rowCount === 0) {
    throw new HttpError(409, 'CONCURRENT_CONVERT_CONFLICT', '동시 수주 변환 충돌이 발생했습니다');
  }

  // 견적 행 조회
  const linesRes = await client.query(
    `SELECT * FROM app.sales_quotation_line
     WHERE quotation_id = $1 AND company_id = $2 AND cancelled_at IS NULL
     ORDER BY line_no ASC`,
    [quotationId, companyId]
  );

  if (linesRes.rowCount === 0) {
    throw new HttpError(400, 'EMPTY_QUOTATION_LINES', '견적에 유효한 품목 행이 없습니다');
  }

  await validateParty(client, companyId, quote.party_id);
  const totalSupply = BigInt(Math.round(Number(quote.total_supply_krw || 0)));
  const totalTax = BigInt(Math.round(Number(quote.total_tax_krw || 0)));
  const totalAmount = totalSupply + totalTax;

  await checkPartyCredit(client, companyId, quote.party_id, totalAmount);

  const orderId = crypto.randomUUID();
  const orderDate = todayKst();
  const documentNo = await nextDocumentNo(client, 'SO', null, orderDate);

  // 수주 헤더 생성
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, branch_id, document_no, party_id, contract_id,
      order_date, delivery_due_date, shipping_address, recipient_name,
      currency_code, supply_amount_krw, tax_amount_krw, total_amount_krw, status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'DRAFT')`,
    [
      orderId,
      companyId,
      branchId,
      documentNo,
      quote.party_id,
      null,
      orderDate,
      input.delivery_due_date || quote.valid_until || null,
      JSON.stringify(input.shipping_address || {}),
      input.recipient_name || null,
      quote.currency_code || 'KRW',
      totalSupply.toString(),
      totalTax.toString(),
      totalAmount.toString(),
    ]
  );

  // 수주 행 생성
  for (let i = 0; i < linesRes.rows.length; i++) {
    const ql = linesRes.rows[i];
    const qty = BigInt(Math.round(Number(ql.quantity)));
    const unitPrice = BigInt(Math.round(Number(ql.unit_price)));
    const discount = BigInt(Math.round(Number(ql.discount_amount_krw || 0)));
    const supply = qty * unitPrice - discount;
    const tax = BigInt(Math.round(Number(ql.tax_amount_krw || 0)));

    await client.query(
      `INSERT INTO app.sales_order_line (
        id, company_id, branch_id, sales_order_id, line_no, item_id,
        quantity, unit_price, supply_amount_krw, tax_amount_krw, delivery_due_date
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        crypto.randomUUID(),
        companyId,
        branchId,
        orderId,
        i + 1,
        ql.item_id,
        qty.toString(),
        unitPrice.toString(),
        supply.toString(),
        tax.toString(),
        input.delivery_due_date || null,
      ]
    );
  }

  return {
    sales_order_id: orderId,
    document_no: documentNo,
    quotation_id: quotationId,
    lines_count: linesRes.rows.length,
    total_amount_krw: totalAmount.toString(),
    status: 'DRAFT',
  };
}
