import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';

export type PaymentRow = {
  id: string;
  company_id: string;
  subscription_invoice_id: string;
  amount_krw: string;
  expires_at: Date;
  quote_snapshot: { planVersionId: string; startsOn: string; endsOn: string };
  status: string;
};

export async function applyPaid(client: PoolClient, row: PaymentRow, paidAt: string): Promise<void> {
  // 1. payment PENDING -> PAID
  const pRes = await client.query(
    `UPDATE app.payment
     SET status = 'PAID', paid_at = $2::timestamptz, updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $3 AND status = 'PENDING'`,
    [row.id, paidAt, row.company_id]
  );
  if (pRes.rowCount !== 1) {
    throw new HttpError(409, 'PAYMENT_STATE_CONFLICT', '결제 상태가 올바르지 않습니다');
  }

  // 2. subscription_invoice ISSUED -> PAID
  const invRes = await client.query(
    `UPDATE app.subscription_invoice
     SET status = 'PAID', updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $2 AND status = 'ISSUED'`,
    [row.subscription_invoice_id, row.company_id]
  );
  if (invRes.rowCount !== 1) {
    throw new HttpError(409, 'PAYMENT_STATE_CONFLICT', '인보이스 상태가 올바르지 않습니다');
  }

  // 3. subscription 갱신 (값은 row.quote_snapshot 에서만)
  const subRes = await client.query(
    `UPDATE app.subscription
     SET plan_version_id = $1, starts_on = $2::date, ends_on = $3::date,
         status = 'ACTIVE', updated_at = clock_timestamp()
     WHERE company_id = $4 AND id = (
       SELECT subscription_id FROM app.subscription_invoice
       WHERE id = $5 AND company_id = $4
     )`,
    [
      row.quote_snapshot.planVersionId,
      row.quote_snapshot.startsOn,
      row.quote_snapshot.endsOn,
      row.company_id,
      row.subscription_invoice_id,
    ]
  );
  if (subRes.rowCount !== 1) {
    throw new HttpError(409, 'PAYMENT_STATE_CONFLICT', '구독 갱신 대상이 올바르지 않습니다');
  }

  // 4. outbox INSERT
  await client.query(
    `INSERT INTO app.outbox_event (
       id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
     ) VALUES (
       app.uuidv7(), $1::uuid, 'payment_paid', 'payment', $2::uuid, $3, json_build_object(
         'payment_id', $2::text,
         'amount_krw', $4::text,
         'subscription_invoice_id', $5::text
       )
     )`,
    [row.company_id, row.id, 'payment_paid:' + row.id, row.amount_krw, row.subscription_invoice_id]
  );
}

export async function applyFailed(client: PoolClient, row: PaymentRow, reason: string): Promise<void> {
  // 1. payment PENDING -> FAILED
  const pRes = await client.query(
    `UPDATE app.payment
     SET status = 'FAILED', failure_reason = $2, updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $3 AND status = 'PENDING'`,
    [row.id, reason, row.company_id]
  );
  if (pRes.rowCount !== 1) {
    throw new HttpError(409, 'PAYMENT_STATE_CONFLICT', '결제 상태가 올바르지 않습니다');
  }

  // 2. subscription_invoice ISSUED -> VOID
  await client.query(
    `UPDATE app.subscription_invoice
     SET status = 'VOID', updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $2 AND status = 'ISSUED'`,
    [row.subscription_invoice_id, row.company_id]
  );

  // 3. outbox INSERT
  await client.query(
    `INSERT INTO app.outbox_event (
       id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
     ) VALUES (
       app.uuidv7(), $1::uuid, 'payment_failed', 'payment', $2::uuid, $3, json_build_object(
         'payment_id', $2::text,
         'reason', $4::text
       )
     )`,
    [row.company_id, row.id, 'payment_failed:' + row.id, reason]
  );
}
