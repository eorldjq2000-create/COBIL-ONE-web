import type { PoolClient } from 'pg';
import type { PaymentRow } from '@/server/billing/payments/effects';
import { HttpError } from '@/server/http/errors';

export async function applyTokenPaid(
  client: PoolClient,
  row: PaymentRow,
  paidAt: string
): Promise<void> {
  const qty = row.quote_snapshot.quantity;
  if (
    !Number.isSafeInteger(qty) ||
    !qty ||
    qty < 100 ||
    String(row.quote_snapshot.totalKrw) !== row.amount_krw
  ) {
    throw new HttpError(409, 'PAYMENT_STATE_CONFLICT', '토큰 결제 내용이 올바르지 않습니다');
  }

  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended('ai_token:' || $1::text, 0))`,
    [row.company_id]
  );

  const lotRes = await client.query(
    `INSERT INTO app.token_lot (
       company_id, created_by, payment_id, purchased_qty, remaining_qty,
       paid_krw, purchased_at, expires_at
     ) VALUES (
       $1, app.current_actor_id(), $2, $3, $3,
       $4, $5::timestamptz, $5::timestamptz + interval '1 year'
     )
     ON CONFLICT (company_id, payment_id) DO NOTHING
     RETURNING id`,
    [row.company_id, row.id, qty, row.amount_krw, paidAt]
  );

  if (lotRes.rowCount !== 1) {
    return;
  }
  const lotId: string = lotRes.rows[0].id;

  await client.query(
    `INSERT INTO app.token_ledger (
       company_id, created_by, event_type, amount, source_type, source_id, idempotency_key
     ) VALUES (
       $1, app.current_actor_id(), 'PURCHASE', $2, 'token_lot', $3, $4
     )
     ON CONFLICT (company_id, idempotency_key) DO NOTHING`,
    [row.company_id, qty, lotId, 'token_purchase:' + row.id]
  );

  await client.query(
    `INSERT INTO app.outbox_event (
       id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
     ) VALUES (
       app.uuidv7(), $1::uuid, 'token_purchased', 'payment', $2::uuid, $3, $4::jsonb
     )
     ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING`,
    [
      row.company_id,
      row.id,
      'token_purchased:' + row.id,
      JSON.stringify({
        paymentId: row.id,
        lotId,
        quantity: qty,
        amountKrw: row.amount_krw,
      }),
    ]
  );
}
