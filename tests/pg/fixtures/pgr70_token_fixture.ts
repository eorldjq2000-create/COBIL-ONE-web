import type { Client } from 'pg';
import crypto from 'node:crypto';
import { TEST_ENV, signWebhook, makeReq } from './bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/tokens/prepare/route';
import { POST as webhookPOST } from '@/app/api/v2/billing/payments/webhook/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';

export async function seedLot(
  client: Client,
  companyId: string,
  o: { qty: number; remaining?: number; expiresIn: string; status?: string }
): Promise<{ paymentId: string; lotId: string }> {
  const remaining = o.remaining ?? o.qty;
  const status = o.status ?? 'ACTIVE';
  const amountKrw = o.qty * 2;

  const payRes = await client.query(
    `INSERT INTO app.payment (company_id, provider, provider_payment_id, amount_krw, status, paid_at, kind)
     VALUES ($1, 'PORTONE', 'seed_' || gen_random_uuid(), $2, 'PAID', clock_timestamp() - interval '1 day', 'TOKEN')
     RETURNING id`,
    [companyId, amountKrw]
  );
  const paymentId: string = payRes.rows[0].id;

  const lotRes = await client.query(
    `INSERT INTO app.token_lot (
       company_id, payment_id, purchased_qty, remaining_qty, paid_krw,
       purchased_at, expires_at, status
     ) VALUES (
       $1, $2, $3, $4, $5,
       clock_timestamp() - interval '1 day', clock_timestamp() + $6::interval, $7
     ) RETURNING id`,
    [companyId, paymentId, o.qty, remaining, amountKrw, o.expiresIn, status]
  );
  const lotId: string = lotRes.rows[0].id;

  if (remaining > 0) {
    await client.query(
      `INSERT INTO app.token_ledger (
         company_id, event_type, amount, source_type, source_id, idempotency_key
       ) VALUES ($1, 'PURCHASE', $2, 'token_lot', $3, 'token_purchase:' || $4)`,
      [companyId, remaining, lotId, paymentId]
    );
  }

  return { paymentId, lotId };
}

export async function buyTokens(o: {
  client: Client;
  pMock: any;
  companyId: string;
  userId: string;
  qty: number;
  via: 'webhook' | 'verify';
  paidAmount?: number;
  pgStatus?: string;
}): Promise<{
  providerPaymentId: string;
  paymentDbId: string;
  amountKrw: string;
  confirm: any;
}> {
  const prepReq = await makeReq(
    'http://localhost/api/v2/billing/tokens/prepare',
    { quantity: o.qty },
    o.userId,
    o.companyId
  );
  const prepRes = await preparePOST(prepReq);
  const prepJson = await prepRes.json();
  const providerPaymentId: string = prepJson.paymentId;
  const amountKrw: string = prepJson.amountKrw;

  if (providerPaymentId) {
    o.pMock.payments.set(providerPaymentId, {
      id: providerPaymentId,
      status: o.pgStatus ?? 'PAID',
      storeId: 'store-test',
      amount: { total: o.paidAmount ?? Number(amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });
  }

  let confirm: any;
  if (o.via === 'webhook') {
    const body = JSON.stringify({
      type: 'Transaction.Paid',
      data: { paymentId: providerPaymentId },
    });
    const sigHdrs = signWebhook(TEST_ENV.PORTONE_WEBHOOK_SECRET, body);
    const whReq = new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...sigHdrs },
      body,
    });
    const res = await webhookPOST(whReq);
    confirm = await res.json();
  } else {
    const verReq = await makeReq(
      'http://localhost/api/v2/billing/payments/verify',
      { paymentId: providerPaymentId },
      o.userId,
      o.companyId
    );
    const res = await verifyPOST(verReq);
    confirm = await res.json();
  }

  const dbRes = await o.client.query(
    'SELECT id FROM app.payment WHERE provider_payment_id = $1',
    [providerPaymentId]
  );
  const paymentDbId: string = dbRes.rows[0]?.id;

  return { providerPaymentId, paymentDbId, amountKrw, confirm };
}
