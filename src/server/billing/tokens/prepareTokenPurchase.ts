import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { HttpError } from '@/server/http/errors';
import { calculateTokenQuote } from './tokenQuote';
import { PAYMENT_TTL_MINUTES } from '@/server/billing/payments/schemas';

export async function prepareTokenPurchase(
  client: PoolClient,
  ctx: { companyId: string; memberId: string },
  input: { quantity: number }
): Promise<{
  paymentId: string;
  storeId: string;
  amountKrw: string;
  currency: 'KRW';
  expiresAt: string;
  orderName: string;
  quantity: number;
  cheaperQuantity: number | null;
}> {
  const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
  if (!storeId) {
    throw new HttpError(503, 'PORTONE_NOT_CONFIGURED', '결제 상점 설정이 없습니다');
  }

  const quote = await calculateTokenQuote(client, input.quantity);
  if (BigInt(quote.totalKrw) <= BigInt(0)) {
    throw new HttpError(400, 'PAYMENT_NOT_REQUIRED', '결제할 금액이 없습니다');
  }

  const paymentId = 'cbl_' + randomUUID().replace(/-/g, '');

  const payRes = await client.query(
    `INSERT INTO app.payment (
       company_id, created_by, subscription_invoice_id, provider,
       provider_payment_id, amount_krw, currency, status, expires_at, quote_snapshot, kind
     ) VALUES (
       $1, $2, NULL, 'PORTONE',
       $3, $4, 'KRW', 'PENDING', clock_timestamp() + make_interval(mins => $5::int), $6::jsonb, 'TOKEN'
     )
     RETURNING expires_at`,
    [
      ctx.companyId,
      ctx.memberId,
      paymentId,
      quote.totalKrw,
      PAYMENT_TTL_MINUTES,
      JSON.stringify({
        kind: 'TOKEN',
        quantity: quote.quantity,
        unitPriceMilli: quote.unitPriceMilli,
        discountRate: quote.discountRate,
        supplyKrw: quote.supplyKrw,
        vatKrw: quote.vatKrw,
        totalKrw: quote.totalKrw,
      }),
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
    orderName: `AI 토큰 ${quote.quantity}개`,
    quantity: quote.quantity,
    cheaperQuantity: quote.cheaperQuantity,
  };
}
