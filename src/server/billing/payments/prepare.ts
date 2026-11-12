import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { calculateQuote } from '@/server/billing/quote';
import { preparePaymentSchema, PAYMENT_TTL_MINUTES } from './schemas';

export async function preparePayment(
  client: PoolClient,
  ctx: { companyId: string; memberId: string },
  input: z.infer<typeof preparePaymentSchema>
): Promise<{
  paymentId: string;
  storeId: string;
  amountKrw: string;
  currency: 'KRW';
  expiresAt: string;
  orderName: string;
}> {
  const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
  if (!storeId) {
    throw new HttpError(503, 'PORTONE_NOT_CONFIGURED', '결제 상점 설정이 없습니다');
  }

  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('billing_prepare:' || $1::text, 0))",
    [ctx.companyId]
  );

  await client.query(
    `SELECT id FROM app.payment
     WHERE company_id = $1 AND kind = 'SUBSCRIPTION' AND renewal_key IS NULL AND status = 'PENDING'
     FOR UPDATE`,
    [ctx.companyId]
  );

  const subRes = await client.query(
    `SELECT id FROM app.subscription
     WHERE company_id = $1 AND cancelled_at IS NULL
     ORDER BY starts_on DESC, created_at DESC, id DESC
     LIMIT 1
     FOR UPDATE`,
    [ctx.companyId]
  );
  if (subRes.rows.length === 0) {
    throw new HttpError(409, 'SUBSCRIPTION_REQUIRED', '활성 구독이 필요합니다');
  }
  const subscriptionId = subRes.rows[0].id;

  const quote = await calculateQuote(client, ctx.companyId, input);
  if (BigInt(quote.totalKrw) <= BigInt(0)) {
    throw new HttpError(400, 'PAYMENT_NOT_REQUIRED', '결제할 금액이 없습니다');
  }

  const superseded = await client.query(
    `UPDATE app.payment
        SET status = 'FAILED', failure_reason = 'SUPERSEDED', updated_at = clock_timestamp()
      WHERE company_id = $1 AND kind = 'SUBSCRIPTION' AND renewal_key IS NULL AND status = 'PENDING'
     RETURNING subscription_invoice_id`,
    [ctx.companyId]
  );
  const supersededInvoiceIds = superseded.rows
    .map((r: { subscription_invoice_id: string | null }) => r.subscription_invoice_id)
    .filter((id): id is string => Boolean(id));
  if (supersededInvoiceIds.length > 0) {
    await client.query(
      `UPDATE app.subscription_invoice
          SET status = 'VOID', updated_at = clock_timestamp()
        WHERE company_id = $1 AND status = 'ISSUED' AND id = ANY($2::uuid[])`,
      [ctx.companyId, supersededInvoiceIds]
    );
  }

  const paymentId = 'cbl_' + randomUUID().replace(/-/g, '');

  const invRes = await client.query(
    `INSERT INTO app.subscription_invoice (
       company_id, created_by, invoice_no, subscription_id,
       billing_period_start, billing_period_end, amount_krw, tax_amount_krw, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ISSUED')
     RETURNING id`,
    [
      ctx.companyId,
      ctx.memberId,
      paymentId,
      subscriptionId,
      quote.startsOn,
      quote.endsOn,
      quote.amountKrw,
      quote.taxAmountKrw,
    ]
  );
  const subscriptionInvoiceId = invRes.rows[0].id;

  const payRes = await client.query(
    `INSERT INTO app.payment (
       company_id, created_by, subscription_invoice_id, provider,
       provider_payment_id, amount_krw, currency, status, expires_at, quote_snapshot
     ) VALUES (
       $1, $2, $3, 'PORTONE',
       $4, $5, 'KRW', 'PENDING', clock_timestamp() + make_interval(mins => $6::int), $7::jsonb
     )
     RETURNING expires_at`,
    [
      ctx.companyId,
      ctx.memberId,
      subscriptionInvoiceId,
      paymentId,
      quote.totalKrw,
      PAYMENT_TTL_MINUTES,
      JSON.stringify(quote),
    ]
  );
  const expiresAt = new Date(payRes.rows[0].expires_at).toISOString();

  await client.query(
    `INSERT INTO app.payment_webhook_route (
       provider, provider_payment_id, target_company_id, actor_member_id
     ) VALUES ('PORTONE', $1, $2, $3)`,
    [paymentId, ctx.companyId, ctx.memberId]
  );

  return {
    paymentId,
    storeId,
    amountKrw: quote.totalKrw,
    currency: 'KRW',
    expiresAt,
    orderName: `구독 ${quote.startsOn}~${quote.endsOn}`,
  };
}
