import { z } from 'zod';
import type { Client, PoolClient } from 'pg';
import { nextDocumentNo } from '@/server/db/documentNo';
import { uuid, version, date, positive, assertOpenPeriod, lockRow, permission,
  unavailable, type Context } from './schema';

const line = z.object({ id: uuid, purchase_order_line_id: uuid, item_id: uuid, quantity: positive }).strict();
const save = z.object({ action: z.literal('save'), id: uuid, row_version: version.optional(),
  purchase_order_id: uuid, subcontractor_id: uuid, order_date: date, lines: z.array(line).min(1).max(1000) }).strict();
const movement = z.object({ action: z.enum(['issue', 'receive']), id: uuid, row_version: version,
  line_id: uuid, source_id: uuid, warehouse_id: uuid, location_id: uuid,
  lot_id: uuid.nullable(), serial_id: uuid.nullable(), quantity: positive, occurred_on: date }).strict();
const settle = z.object({ action: z.literal('settle'), id: uuid, row_version: version, settled_on: date }).strict();
export const subcontractSchema = z.union([save, movement, settle]);

export async function processSubcontract(ctx: Context & { input: z.infer<typeof subcontractSchema> }) {
  const input = ctx.input;
  await permission(ctx, input.action === 'settle' ? 'approve' : 'update', 'subcontract_order');
  if (input.action === 'save') {
    await assertOpenPeriod(ctx, input.order_date);
    unavailable('SUBCONTRACT_PURCHASE_LINK_NOT_INTEGRATED');
  }
  await lockRow(ctx, 'subcontract_order', input.id, input.row_version);
  await assertOpenPeriod(ctx, input.action === 'settle' ? input.settled_on : input.occurred_on);
  unavailable(input.action === 'settle' ? 'SUBCONTRACT_FINANCE_NOT_INTEGRATED' : 'SUBCONTRACT_STOCK_NOT_INTEGRATED');
}

export interface SubcontractMaterialIssueParams {
  subcontract_order_id: string;
  item_id: string;
  from_location_id: string;
  to_location_id?: string | null;
  quantity: string | number;
  occurred_on: string;
  unit_price?: string | number;
  idempotency_key?: string;
  document_no?: string;
}

export async function executeSubcontractMaterialIssue(
  client: PoolClient | Client,
  companyId: string,
  branchId: string | null,
  userId: string,
  params: SubcontractMaterialIssueParams
) {
  const { subcontract_order_id, item_id, from_location_id, to_location_id, quantity, occurred_on, unit_price = 0 } = params;
  let docNo = params.document_no;
  if (!docNo) {
    try {
      docNo = await nextDocumentNo(client, 'MOV' as any, null, occurred_on);
    } catch {
      docNo = `MOV-${occurred_on.replace(/-/g, '')}-${subcontract_order_id.slice(0, 8)}`;
    }
  }
  const qtyStr = String(quantity);
  const priceNum = Math.round(Number(unit_price));
  const amountKrw = BigInt(Math.round(Number(quantity))) * BigInt(priceNum);
  const idemKey = params.idempotency_key ?? `subcontract-issue:${subcontract_order_id}:${docNo}`;

  const movRes = await client.query<{ id: string }>(
    `INSERT INTO app.stock_movement
     (company_id, branch_id, movement_no, item_id, from_location_id, to_location_id,
      quantity, unit_price, amount_krw, movement_date, movement_type, source_type, source_id,
      status, idempotency_key, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, 'SUBCONTRACT_ISSUE', 'SUBCONTRACT_ORDER', $11,
             'POSTED', $12, $13, $13)
     RETURNING id`,
    [
      companyId, branchId ?? null, docNo, item_id, from_location_id, to_location_id ?? null,
      qtyStr, priceNum, amountKrw.toString(), occurred_on, subcontract_order_id, idemKey, userId,
    ]
  );
  const movId = movRes.rows[0].id;

  const issueRes = await client.query<{ id: string }>(
    `INSERT INTO app.subcontract_material_issue
     (company_id, branch_id, subcontract_order_id, stock_movement_id, issued_quantity, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $6)
     RETURNING id`,
    [companyId, branchId ?? null, subcontract_order_id, movId, qtyStr, userId]
  );

  await client.query(
    `UPDATE app.subcontract_order
     SET status='MATERIAL_ISSUED', row_version=row_version+1, updated_at=clock_timestamp(), updated_by=$2
     WHERE id=$1 AND status='ISSUED'`,
    [subcontract_order_id, userId]
  );

  return { issue_id: issueRes.rows[0].id, stock_movement_id: movId };
}

export async function executeSubcontractReceipt(
  client: PoolClient | Client,
  companyId: string,
  branchId: string | null,
  userId: string,
  params: {
    subcontract_order_id: string;
    goods_receipt_id?: string | null;
    received_quantity: string | number;
    received_on: string;
  }
) {
  const { subcontract_order_id, goods_receipt_id = null, received_quantity, received_on } = params;
  const qtyStr = String(received_quantity);

  const res = await client.query<{ id: string }>(
    `INSERT INTO app.subcontract_receipt
     (company_id, branch_id, subcontract_order_id, goods_receipt_id, received_quantity, received_on, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6::date, $7, $7)
     RETURNING id`,
    [companyId, branchId ?? null, subcontract_order_id, goods_receipt_id, qtyStr, received_on, userId]
  );

  await client.query(
    `UPDATE app.subcontract_order
     SET status='RECEIVED', row_version=row_version+1, updated_at=clock_timestamp(), updated_by=$2
     WHERE id=$1`,
    [subcontract_order_id, userId]
  );

  return { receipt_id: res.rows[0].id };
}
