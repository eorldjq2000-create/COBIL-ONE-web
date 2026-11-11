import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { confirmPayment } from './confirm';
import {
  PAYMENT_PROVIDER,
  RECONCILE_MIN_AGE_MINUTES,
  RECONCILE_MAX_AGE_DAYS,
  RECONCILE_BATCH_LIMIT,
} from './schemas';

export type ReconcileSummary = {
  scanned: number;
  paid: number;
  failed: number;
  pending: number;
  skipped: number;
  errors: number;
  truncated: boolean;
};

export async function reconcilePendingPayments(): Promise<ReconcileSummary> {
  const pool = getPool();
  const { rows } = await pool.query<{
    provider_payment_id: string;
    target_company_id: string;
    actor_member_id: string;
  }>(
    `SELECT provider_payment_id, target_company_id, actor_member_id
     FROM app.payment_webhook_route
     WHERE provider = $1
       AND created_at < now() - make_interval(mins => $2)
       AND created_at > now() - make_interval(days => $3)
     ORDER BY created_at ASC
     LIMIT $4`,
    [
      PAYMENT_PROVIDER,
      RECONCILE_MIN_AGE_MINUTES,
      RECONCILE_MAX_AGE_DAYS,
      RECONCILE_BATCH_LIMIT,
    ]
  );

  const summary: ReconcileSummary = {
    scanned: rows.length,
    paid: 0,
    failed: 0,
    pending: 0,
    skipped: 0,
    errors: 0,
    truncated: rows.length === RECONCILE_BATCH_LIMIT,
  };

  for (const row of rows) {
    try {
      const result = await withRequest(
        { user_id: row.actor_member_id, companyId: row.target_company_id },
        (client) => confirmPayment(client, row.target_company_id, row.provider_payment_id)
      );

      if (result.alreadyProcessed) {
        summary.skipped += 1;
      } else if (result.status === 'PAID') {
        summary.paid += 1;
      } else if (result.status === 'FAILED') {
        summary.failed += 1;
      } else if (result.status === 'PENDING') {
        summary.pending += 1;
      }
    } catch {
      summary.errors += 1;
    }
  }

  return summary;
}
