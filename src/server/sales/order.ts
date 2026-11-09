import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import { nextDocumentNo } from '../db/documentNo';
import { todayKst } from '../time/kstDate';
import type { CreateSalesOrderInput } from './types';
import { validateParty, validateContract, validateAndCalculateLines, checkPartyCredit } from './pricing';

export const toSafeNumberOrString = (val: bigint) =>
  val <= BigInt(Number.MAX_SAFE_INTEGER) && val >= BigInt(-Number.MAX_SAFE_INTEGER)
    ? Number(val)
    : val.toString();

export async function createSalesOrderTx(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  input: CreateSalesOrderInput
) {
  await validateParty(client, companyId, input.party_id);
  if (input.contract_id) {
    await validateContract(client, companyId, input.contract_id, input.party_id);
  }

  const { lines, totalSupply, totalTax, totalAmount } = await validateAndCalculateLines(
    client,
    companyId,
    input.lines
  );

  await checkPartyCredit(client, companyId, input.party_id, totalAmount);

  const orderId = crypto.randomUUID();
  const orderDate = input.order_date || todayKst();
  const documentNo = await nextDocumentNo(client, 'SO', null, orderDate);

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
      input.party_id,
      input.contract_id || null,
      orderDate,
      input.delivery_due_date || null,
      JSON.stringify(input.shipping_address || {}),
      input.recipient_name || null,
      input.currency_code || 'KRW',
      totalSupply.toString(),
      totalTax.toString(),
      totalAmount.toString(),
    ]
  );

  for (const line of lines) {
    await client.query(
      `INSERT INTO app.sales_order_line (
        id, company_id, branch_id, sales_order_id, line_no, item_id,
        quantity, unit_price, supply_amount_krw, tax_amount_krw, delivery_due_date
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        line.id,
        companyId,
        branchId,
        orderId,
        line.lineNo,
        line.itemId,
        line.quantity.toString(),
        line.unitPrice.toString(),
        line.supplyAmount.toString(),
        line.taxAmount.toString(),
        line.deliveryDueDate,
      ]
    );
  }

  return {
    order: {
      id: orderId,
      document_no: documentNo,
      party_id: input.party_id,
      contract_id: input.contract_id || null,
      order_date: orderDate,
      supply_amount_krw: toSafeNumberOrString(totalSupply),
      tax_amount_krw: toSafeNumberOrString(totalTax),
      total_amount_krw: toSafeNumberOrString(totalAmount),
      status: 'DRAFT',
      lines: lines.map((l) => ({
        id: l.id,
        line_no: l.lineNo,
        item_id: l.itemId,
        quantity: toSafeNumberOrString(l.quantity),
        unit_price: toSafeNumberOrString(l.unitPrice),
        supply_amount_krw: toSafeNumberOrString(l.supplyAmount),
        tax_amount_krw: toSafeNumberOrString(l.taxAmount),
        delivery_due_date: l.deliveryDueDate,
      })),
    },
  };
}

export async function confirmSalesOrderTx(
  client: PoolClient,
  companyId: string,
  orderId: string
) {
  const orderRes = await client.query(
    `SELECT * FROM app.sales_order
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [orderId, companyId]
  );

  if (orderRes.rowCount === 0) {
    throw new HttpError(404, 'SALES_ORDER_NOT_FOUND', '수주를 찾을 수 없습니다');
  }

  const order = orderRes.rows[0];
  if (order.status !== 'DRAFT') {
    throw new HttpError(400, 'INVALID_TRANSITION', 'DRAFT 상태의 수주만 확정할 수 있습니다');
  }

  const linesCountRes = await client.query(
    `SELECT count(*)::int AS count
     FROM app.sales_order_line
     WHERE sales_order_id = $1 AND company_id = $2`,
    [orderId, companyId]
  );

  if ((linesCountRes.rows[0]?.count || 0) === 0) {
    throw new HttpError(400, 'EMPTY_ORDER_LINES', '수주 품목 행이 없어 확정할 수 없습니다');
  }

  const updateRes = await client.query(
    `UPDATE app.sales_order
     SET status = 'APPROVED', updated_at = clock_timestamp(), row_version = row_version + 1
     WHERE id = $1 AND company_id = $2
     RETURNING id, document_no, status, row_version`,
    [orderId, companyId]
  );

  return {
    order: updateRes.rows[0],
    confirmed: true,
  };
}
