import { randomUUID } from 'node:crypto';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { calculateQuote } from '../quote';
import { payWithPortOneBillingKey } from '../portone/client';
import { confirmPayment } from '../payments/confirm';
import { decryptBillingKey } from './billingKeyCrypto';

export type RenewalSummary = {
  scanned: number; renewed: number; failed: number; pending: number; skipped: number; errors: number;
};

export async function renewDueSubscriptions(): Promise<RenewalSummary> {
  const pool = getPool();
  const { rows } = await pool.query<{ subscription_id: string; target_company_id: string; actor_member_id: string }>(
    'SELECT subscription_id, target_company_id, actor_member_id FROM app.subscription_renewal_route ORDER BY created_at LIMIT 500'
  );

  const summary: RenewalSummary = { scanned: rows.length, renewed: 0, failed: 0, pending: 0, skipped: 0, errors: 0 };

  for (const route of rows) {
    try {
      const ready = await withRequest(
        { user_id: route.actor_member_id, companyId: route.target_company_id },
        async (client) => {
          const subRes = await client.query<{ id: string; ends_on: string; status: string; plan_version_id: string }>(
            `SELECT id, ends_on::text, status, plan_version_id FROM app.subscription
             WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL AND auto_renew
               AND status IN ('ACTIVE', 'PAST_DUE') AND ends_on <= (now() AT TIME ZONE 'Asia/Seoul')::date
               AND (next_attempt_at IS NULL OR next_attempt_at <= clock_timestamp())
             FOR UPDATE SKIP LOCKED`,
            [route.subscription_id, route.target_company_id]
          );
          if (subRes.rows.length === 0) return { kind: 'SKIPPED' as const };
          const sub = subRes.rows[0];

          const keyRes = await client.query<{ id: string; billing_key_enc: Buffer }>(
            "SELECT id, billing_key_enc FROM app.billing_key WHERE company_id = $1 AND status = 'ACTIVE' LIMIT 1",
            [route.target_company_id]
          );
          if (keyRes.rows.length === 0) return { kind: 'SKIPPED' as const };
          const billingKey = decryptBillingKey(route.target_company_id, keyRes.rows[0].billing_key_enc);

          const renewalKey = `sub:${sub.id}:${sub.ends_on}`;

          const pendPay = await client.query<{ id: string; provider_payment_id: string; amount_krw: string; quote_snapshot: any }>(
            "SELECT id, provider_payment_id, amount_krw, quote_snapshot FROM app.payment WHERE company_id = $1 AND renewal_key = $2 AND status = 'PENDING' LIMIT 1",
            [route.target_company_id, renewalKey]
          );

          if (pendPay.rows.length > 0) {
            const p = pendPay.rows[0];
            return { kind: 'READY' as const, subscriptionId: sub.id, providerPaymentId: p.provider_payment_id, amountKrw: p.amount_krw, billingKey, orderName: '구독 자동갱신' };
          }

          const prevPayRes = await client.query<{ quote_snapshot: any; amount_krw: string }>(
            `SELECT p.quote_snapshot, p.amount_krw FROM app.payment p
             JOIN app.subscription_invoice i ON i.id = p.subscription_invoice_id
             WHERE i.subscription_id = $1 AND p.company_id = $2 AND p.status = 'PAID'
             ORDER BY p.paid_at DESC, p.created_at DESC LIMIT 1`,
            [sub.id, route.target_company_id]
          );
          if (prevPayRes.rows.length === 0) return { kind: 'SKIPPED' as const };
          const prevPay = prevPayRes.rows[0];
          const snap = typeof prevPay.quote_snapshot === 'string' ? JSON.parse(prevPay.quote_snapshot) : prevPay.quote_snapshot;

          const dateRes = await client.query<{ starts_on: string; ends_on: string }>(
            "SELECT ($1::date + interval '1 day')::date::text as starts_on, (($1::date + interval '1 day')::date + interval '1 month' - interval '1 day')::date::text as ends_on",
            [sub.ends_on]
          );
          const { starts_on: startsOn, ends_on: endsOn } = dateRes.rows[0];
          const quote = await calculateQuote(
            client,
            route.target_company_id,
            {
              planVersionId: snap.planVersionId,
              seats: snap.seats,
              startsOn,
              endsOn,
              ...(Array.isArray(snap.modules) && snap.modules.length > 0 ? { modules: snap.modules } : {}),
              ...(snap.addons && Object.keys(snap.addons).length > 0 ? { addons: snap.addons } : {}),
              ...(typeof snap.extraSeats === 'number' && snap.extraSeats > 0 ? { extraSeats: snap.extraSeats } : {}),
            },
            { renewal: true }
          );

          const baselineKrw = typeof snap.recurringTotalKrw === 'string' ? snap.recurringTotalKrw : prevPay.amount_krw;
          if (BigInt(quote.totalKrw) > BigInt(baselineKrw)) {
            await client.query(
              `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)
               VALUES (app.uuidv7(), $1::uuid, 'renewal_price_increase', 'subscription', $2::uuid, $3, $4::jsonb)
               ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING`,
              [route.target_company_id, sub.id, `renewal_price_increase:${renewalKey}`, JSON.stringify({ subscriptionId: sub.id, previousKrw: baselineKrw, newKrw: quote.totalKrw })]
            );
            return { kind: 'SKIPPED' as const };
          }

          const paymentId = 'cbl_' + randomUUID().replace(/-/g, '');
          try {
            const invRes = await client.query(
              `INSERT INTO app.subscription_invoice (company_id, created_by, invoice_no, subscription_id, billing_period_start, billing_period_end, amount_krw, tax_amount_krw, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ISSUED') RETURNING id`,
              [route.target_company_id, route.actor_member_id, paymentId, sub.id, quote.startsOn, quote.endsOn, quote.amountKrw, quote.taxAmountKrw]
            );
            await client.query(
              `INSERT INTO app.payment (company_id, created_by, subscription_invoice_id, provider, provider_payment_id, amount_krw, currency, status, expires_at, quote_snapshot, renewal_key)
               VALUES ($1, $2, $3, 'PORTONE', $4, $5, 'KRW', 'PENDING', clock_timestamp() + interval '3 days', $6::jsonb, $7)`,
              [route.target_company_id, route.actor_member_id, invRes.rows[0].id, paymentId, quote.totalKrw, JSON.stringify(quote), renewalKey]
            );
          } catch (e: any) {
            if (e?.code === '23505') return { kind: 'SKIPPED' as const };
            throw e;
          }

          return { kind: 'READY' as const, subscriptionId: sub.id, providerPaymentId: paymentId, amountKrw: quote.totalKrw, billingKey, orderName: `구독 자동갱신 ${startsOn}~${endsOn}` };
        }
      );

      if (ready.kind === 'SKIPPED') {
        summary.skipped++;
        continue;
      }

      await payWithPortOneBillingKey(ready.providerPaymentId, {
        billingKey: ready.billingKey, orderName: ready.orderName, amountTotal: Number(ready.amountKrw), customerId: `cmp_${route.target_company_id}`,
      });

      await withRequest({ user_id: route.actor_member_id, companyId: route.target_company_id }, async (client) => {
        const confirmResult = await confirmPayment(client, route.target_company_id, ready.providerPaymentId);
        if (confirmResult.status === 'PAID') {
          await client.query('UPDATE app.subscription SET renewal_attempts = 0, next_attempt_at = NULL, updated_at = clock_timestamp() WHERE id = $1 AND company_id = $2', [ready.subscriptionId, route.target_company_id]);
          summary.renewed++;
        } else if (confirmResult.status === 'FAILED') {
          const failRes = await client.query(
            `UPDATE app.subscription
             SET renewal_attempts = renewal_attempts + 1,
                 status = CASE WHEN renewal_attempts + 1 >= 4 THEN 'SUSPENDED' ELSE 'PAST_DUE' END,
                 next_attempt_at = CASE
                   WHEN renewal_attempts + 1 = 1 THEN clock_timestamp() + interval '1 day'
                   WHEN renewal_attempts + 1 = 2 THEN clock_timestamp() + interval '3 days'
                   WHEN renewal_attempts + 1 = 3 THEN clock_timestamp() + interval '7 days'
                   ELSE NULL
                 END, updated_at = clock_timestamp()
             WHERE id = $1 AND company_id = $2
             RETURNING status`,
            [ready.subscriptionId, route.target_company_id]
          );
          if (failRes.rows[0]?.status === 'SUSPENDED') {
            await client.query("SELECT app.set_company_modules_access($1::uuid, 'READ_ONLY')", [route.target_company_id]);
          }
          summary.failed++;
        } else if (confirmResult.status === 'PENDING') {
          summary.pending++;
        }
      });
    } catch (err) {
      console.error('[autopay.renewal] renewal_error', { subscriptionId: route.subscription_id, code: String((err as { code?: unknown })?.code ?? (err instanceof Error ? err.name : 'unknown')) });
      summary.errors++;
      try {
        await withRequest({ user_id: route.actor_member_id, companyId: route.target_company_id }, async (client) => {
          await client.query(
            `UPDATE app.subscription
             SET renewal_attempts = LEAST(renewal_attempts + 1, 10),
                 next_attempt_at = clock_timestamp() + CASE
                   WHEN renewal_attempts + 1 = 1 THEN interval '1 day'
                   WHEN renewal_attempts + 1 = 2 THEN interval '3 days'
                   ELSE interval '7 days'
                 END,
                 updated_at = clock_timestamp()
             WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL AND status IN ('ACTIVE','PAST_DUE')`,
            [route.subscription_id, route.target_company_id]
          );
        });
      } catch {
        // 기록 쿼리 자체 실패 시 다음 구독으로 계속
      }
    }
  }

  return summary;
}
