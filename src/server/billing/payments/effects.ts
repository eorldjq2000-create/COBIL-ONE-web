import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { applyTokenPaid } from '@/server/billing/tokens/applyTokenPaid';
import { applyPaidEntitlements } from './paidExtras';

export type PaymentRow = {
  id: string;
  company_id: string;
  subscription_invoice_id: string | null;
  kind: 'SUBSCRIPTION' | 'TOKEN';
  amount_krw: string;
  expires_at: Date;
  quote_snapshot: {
    kind?: string;
    quantity?: number;
    totalKrw?: string;
    planVersionId?: string;
    startsOn?: string;
    endsOn?: string;
    modules?: string[];
    prorate?: boolean;
    recurringTotalKrw?: string;
    amountKrw?: string;
    listAmountKrw?: string;
    discountKrw?: string;
    couponCode?: string;
    couponId?: string;
    addons?: { addon_hometax?: number; addon_bank?: number };
    extraSeats?: number;
  };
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

  if (row.kind === 'TOKEN') {
    await applyTokenPaid(client, row, paidAt);
    return;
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
  let subRes;
  if (row.quote_snapshot.prorate === true) {
    subRes = await client.query(
      `UPDATE app.subscription
       SET updated_at = clock_timestamp()
       WHERE company_id = $1 AND id = (
         SELECT subscription_id FROM app.subscription_invoice
         WHERE id = $2 AND company_id = $1
       )
       RETURNING id`,
      [row.company_id, row.subscription_invoice_id]
    );
  } else {
    subRes = await client.query(
      `UPDATE app.subscription
       SET plan_version_id = $1, starts_on = $2::date, ends_on = $3::date,
           status = 'ACTIVE', updated_at = clock_timestamp()
       WHERE company_id = $4 AND id = (
         SELECT subscription_id FROM app.subscription_invoice
         WHERE id = $5 AND company_id = $4
       )
       RETURNING id`,
      [
        row.quote_snapshot.planVersionId,
        row.quote_snapshot.startsOn,
        row.quote_snapshot.endsOn,
        row.company_id,
        row.subscription_invoice_id,
      ]
    );
  }
  if (subRes.rowCount !== 1) {
    throw new HttpError(409, 'PAYMENT_STATE_CONFLICT', '구독 갱신 대상이 올바르지 않습니다');
  }
  const subscriptionId: string = subRes.rows[0].id;

  if (Array.isArray(row.quote_snapshot.modules) && row.quote_snapshot.modules.length > 0) {
    await client.query(
      'SELECT app.apply_module_purchase($1::uuid, $2::uuid, $3::text[], $4::date)',
      [row.company_id, subscriptionId, row.quote_snapshot.modules, row.quote_snapshot.endsOn]
    );
  }
  await applyPaidEntitlements(client, row, subscriptionId);
  await client.query("SELECT app.set_company_modules_access($1::uuid, 'ON')", [row.company_id]);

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
