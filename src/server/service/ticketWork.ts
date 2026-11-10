import { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { executeStockMovement } from '@/server/inventory/movement';

export const IssuePartsSchema = z
  .object({
    warehouse_id: z.string().uuid(),
    location_id: z.string().uuid().optional(),
    parts: z
      .array(
        z
          .object({
            item_id: z.string().uuid(),
            item_name: z.string().max(200).optional(),
            qty: z.number().int().min(1).max(100000),
            unit_price: z.number().int().min(0).max(10000000000),
            lot_id: z.string().uuid().optional(),
          })
          .strict()
      )
      .min(1)
      .max(20),
    note: z.string().max(1000).optional(),
  })
  .strict();

export const CompleteTicketSchema = z
  .object({
    labor_minutes: z.number().int().min(0).max(100000),
    labor_rate: z.number().int().min(0).max(10000000).default(0),
    note: z.string().max(1000).optional(),
  })
  .strict();

export type IssuePartsInput = z.infer<typeof IssuePartsSchema>;
export type CompleteTicketInput = z.infer<typeof CompleteTicketSchema>;

export function laborAmount(minutes: number, rate = 0): number {
  return Math.floor((minutes * rate) / 60);
}

export function laborTax(amount: number): number {
  return Math.floor(amount / 10);
}

export async function issueServiceParts(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  ticketId: string,
  input: IssuePartsInput,
  idempotencyKey?: string
) {
  const ticketRes = await client.query(
    `SELECT * FROM app.service_ticket
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL
     FOR UPDATE`,
    [companyId, ticketId]
  );
  if (ticketRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '서비스 티켓을 찾을 수 없습니다');
  }
  const ticket = ticketRes.rows[0];

  if (ticket.status !== 'ASSIGNED' && ticket.status !== 'IN_SERVICE') {
    throw new HttpError(409, 'INVALID_STATE', '부품을 출고할 수 없는 티켓 상태입니다');
  }

  let fromLocationId: string;
  if (input.location_id) {
    const locRes = await client.query(
      `SELECT id, warehouse_id FROM app.stock_location
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, input.location_id]
    );
    if (locRes.rows.length === 0 || locRes.rows[0].warehouse_id !== input.warehouse_id) {
      throw new HttpError(400, 'LOCATION_MISMATCH', '출고 위치와 창고가 일치하지 않습니다');
    }
    fromLocationId = locRes.rows[0].id;
  } else {
    const locRes = await client.query(
      `SELECT id FROM app.stock_location
       WHERE company_id = $1 AND warehouse_id = $2 AND location_type = 'INTERNAL' AND cancelled_at IS NULL
       ORDER BY code ASC
       LIMIT 1`,
      [companyId, input.warehouse_id]
    );
    if (locRes.rows.length === 0) {
      throw new HttpError(400, 'LOCATION_REQUIRED', '창고에 사용 가능한 보관 위치가 없습니다');
    }
    fromLocationId = locRes.rows[0].id;
  }

  const partUsages = [];
  const effectiveBranchId = branchId || ticket.branch_id || null;

  for (let i = 0; i < input.parts.length; i++) {
    const part = input.parts[i];
    const partIdemKey = idempotencyKey ? `${idempotencyKey}:part:${i}` : undefined;
    const movement = await executeStockMovement(
      client,
      companyId,
      effectiveBranchId,
      {
        item_id: part.item_id,
        from_location_id: fromLocationId,
        quantity: part.qty,
        unit_price: part.unit_price,
        movement_type: 'ISSUE',
        source_type: 'SERVICE_TICKET',
        source_id: ticketId,
        lot_id: part.lot_id,
      },
      partIdemKey
    );

    const usageRes = await client.query(
      `INSERT INTO app.service_part_usage (
         company_id, branch_id, service_ticket_id, item_id, quantity, stock_movement_id
       ) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [companyId, effectiveBranchId, ticketId, part.item_id, part.qty, movement.id]
    );
    partUsages.push(usageRes.rows[0]);
  }

  let finalTicket = ticket;
  if (ticket.status === 'ASSIGNED') {
    const updRes = await client.query(
      `UPDATE app.service_ticket
       SET status = 'IN_SERVICE', row_version = row_version + 1, updated_at = clock_timestamp()
       WHERE company_id = $1 AND id = $2
       RETURNING *`,
      [companyId, ticketId]
    );
    finalTicket = updRes.rows[0];
  }

  return { ticket: finalTicket, part_usages: partUsages };
}

export async function completeServiceTicket(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  ticketId: string,
  input: CompleteTicketInput
) {
  const ticketRes = await client.query(
    `SELECT * FROM app.service_ticket
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL
     FOR UPDATE`,
    [companyId, ticketId]
  );
  if (ticketRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '서비스 티켓을 찾을 수 없습니다');
  }
  const ticket = ticketRes.rows[0];

  if (ticket.status !== 'IN_SERVICE') {
    throw new HttpError(409, 'INVALID_STATE', '수리를 완료할 수 없는 티켓 상태입니다');
  }

  const effectiveBranchId = branchId || ticket.branch_id || null;
  const laborMin = input.labor_minutes;
  const laborRate = input.labor_rate ?? 0;
  const laborAmt = laborAmount(laborMin, laborRate);
  let laborChargeRow = null;

  if (laborAmt > 0) {
    const taxAmt = laborTax(laborAmt);
    const chargeRes = await client.query(
      `INSERT INTO app.service_charge (
         company_id, branch_id, service_ticket_id, charge_type, amount_krw, tax_amount_krw, journal_entry_id
       ) VALUES ($1, $2, $3, 'LABOR', $4, $5, null)
       RETURNING *`,
      [companyId, effectiveBranchId, ticketId, laborAmt, taxAmt]
    );
    laborChargeRow = chargeRes.rows[0];
  }

  const updRes = await client.query(
    `UPDATE app.service_ticket
     SET status = 'COMPLETED', row_version = row_version + 1, updated_at = clock_timestamp()
     WHERE company_id = $1 AND id = $2
     RETURNING *`,
    [companyId, ticketId]
  );

  return { ticket: updRes.rows[0], labor_charge: laborChargeRow };
}
