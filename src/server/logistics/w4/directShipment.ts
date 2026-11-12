import crypto from 'node:crypto';
import Big from 'big.js';
import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { nextDocumentNo } from '@/server/db/documentNo';
import { todayKst } from '@/server/time/kstDate';
import { calculateTaxAmount } from '@/server/finance/tax';
import { createSalesJournalEntry } from '@/server/finance/createSalesJournalEntry';
import { isLinkEnabled } from '@/server/modules/hasModules';
import { idSchema, quantitySchema, dependencyBlocked } from './schema';
import {
  requireRowPermission,
  requireLocation,
  validateItems,
  validatePartyAndCarrier,
} from './reservation';

export const createDirectShipmentSchema = z.object({
  party_id: idSchema,
  from_location_id: idSchema,
  carrier_id: idSchema.optional(),
  tracking_no: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/).optional(),
  lines: z.array(z.object({
    item_id: idSchema,
    quantity: quantitySchema,
    unit_price: z.union([
      z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
      z.string().regex(/^[1-9]\d{0,14}$/),
    ]).transform(String),
  }).strict()).min(1).max(200).superRefine((lines, ctx) => {
    const ids = new Set<string>();
    for (const l of lines) {
      if (ids.has(l.item_id)) ctx.addIssue({ code: 'custom', message: 'Duplicate item' });
      ids.add(l.item_id);
    }
  }),
}).strict();

export async function createDirectShipment(ctx: RouteContext<z.infer<typeof createDirectShipmentSchema>>) {
  const { client, companyId, memberId, input } = ctx;
  const branch = ctx.branchId ?? null;
  await requireRowPermission(ctx, branch, 'shipment', 'create');
  await requireLocation(ctx, input.from_location_id, branch);

  const items = input.lines.map(l => l.item_id);
  await validateItems(client, companyId, items);
  await validatePartyAndCarrier(client, companyId, input.party_id, input.carrier_id, branch);

  const today = todayKst();
  const shipmentId = crypto.randomUUID();
  const documentNo = await nextDocumentNo(client, 'SHP', null, today);

  const balances = await client.query<{ item_id: string; available: string }>(
    `SELECT item_id,(on_hand-reserved-hold)::text AS available FROM app.stock_balance
     WHERE company_id=$1 AND location_id=$2 AND item_id=ANY($3::uuid[])
       AND lot_id IS NULL AND serial_id IS NULL AND cancelled_at IS NULL ORDER BY item_id FOR UPDATE`,
    [companyId, input.from_location_id, items]
  );
  const available = new Map(balances.rows.map(row => [row.item_id, new Big(row.available)]));
  for (const line of input.lines) {
    const remaining = (available.get(line.item_id) ?? new Big(0)).minus(line.quantity);
    if (remaining.lt(0)) throw new HttpError(409, 'INSUFFICIENT_STOCK', '재고 부족 또는 비즈니스 제약조건 위반입니다');
    available.set(line.item_id, remaining);
  }

  let totalSupply = BigInt(0);
  let totalTax = BigInt(0);
  const lineCalcs: { lineId: string; movementNo: string; supply: bigint; tax: bigint }[] = [];
  for (const line of input.lines) {
    const lineId = crypto.randomUUID();
    const movementNo = await nextDocumentNo(client, 'MOV', null, today);
    const supply = BigInt(new Big(line.quantity).times(line.unit_price).round(0, Big.roundDown).toFixed(0));
    const tax = await calculateTaxAmount(client, companyId, supply);
    totalSupply += supply;
    totalTax += tax;
    lineCalcs.push({ lineId, movementNo, supply, tax });
  }

  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  if (totalSupply > maxSafe || totalTax > maxSafe || (totalSupply + totalTax) > maxSafe) {
    return dependencyBlocked('LOGISTICS_FINANCE_DECIMAL_CONTRACT_REQUIRED');
  }

  await client.query(
    `INSERT INTO app.shipment
      (id, company_id, branch_id, document_no, carrier_id, sales_order_id, party_id, tracking_no, status, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, 'PLANNED', $8, $8)`,
    [shipmentId, companyId, branch, documentNo, input.carrier_id ?? null, input.party_id, input.tracking_no ?? null, memberId]
  );

  for (let i = 0; i < input.lines.length; i++) {
    const line = input.lines[i];
    const { lineId, movementNo, supply, tax } = lineCalcs[i];
    await client.query(
      `INSERT INTO app.shipment_line
        (id, company_id, branch_id, shipment_id, sales_order_line_id, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw, created_by, updated_by)
       VALUES ($1, $2, $3, $4, NULL, $5, $6, $7, $8, $9, $10, $10)`,
      [lineId, companyId, branch, shipmentId, line.item_id, line.quantity, line.unit_price, supply.toString(), tax.toString(), memberId]
    );
    await client.query(
      `INSERT INTO app.stock_movement
        (id, company_id, branch_id, movement_no, item_id, from_location_id, quantity, unit_price, amount_krw,
         movement_date, movement_type, source_type, source_id, status, idempotency_key, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ISSUE', 'SHIPMENT', $11, 'POSTED', $12, $13, $13)`,
      [crypto.randomUUID(), companyId, branch, movementNo, line.item_id, input.from_location_id,
       line.quantity, line.unit_price, supply.toString(), today, shipmentId, `${shipmentId}:sm:${lineId}`, memberId]
    );
  }

  const journal = await isLinkEnabled(client, companyId, 'L2') ? await createSalesJournalEntry({
    client, companyId, branchId: branch, user_id: ctx.user_id,
    shipmentId, shipmentDocNo: documentNo, partyId: input.party_id,
    supplyAmount: Number(totalSupply), taxAmount: Number(totalTax), totalAmount: Number(totalSupply + totalTax),
    idempotencyKey: ctx.idempotencyKey,
  }) : null;

  await client.query(
    `UPDATE app.shipment SET status='SHIPPED', shipped_at=clock_timestamp(), updated_at=clock_timestamp(),
     updated_by=$3, row_version=row_version+1 WHERE company_id=$1 AND id=$2`,
    [companyId, shipmentId, memberId]
  );

  return {
    shipment: { id: shipmentId, document_no: documentNo, sales_order_id: null, party_id: input.party_id, status: 'SHIPPED' },
    journal_entry: journal,
    ...(journal ? {} : { skippedLinks: ['L2'] }),
  };
}
