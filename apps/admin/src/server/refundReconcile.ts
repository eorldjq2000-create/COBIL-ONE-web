import type { PoolClient } from 'pg';
import { getAdminPool } from './operatorAuth';
import { getPortOnePayment } from '../../../../src/server/billing/portone/client';

export type ReconcileSummary = {
  checked: number;
  completed: number;
  failed: number;
  stuck: number;
};

export async function reconcileStuckRefunds(
  options: { minAgeMinutes?: number; now?: Date } = {}
): Promise<ReconcileSummary> {
  const minAgeMinutes = options.minAgeMinutes ?? 10;
  const now = options.now ?? new Date();

  const summary: ReconcileSummary = {
    checked: 0,
    completed: 0,
    failed: 0,
    stuck: 0,
  };

  const pool = getAdminPool();
  let client: PoolClient | undefined;
  let rows: Array<{ refund_id: string; provider_payment_id: string; created_at: Date | string; older_than_24h: boolean }>;

  try {
    client = await pool.connect();
    const res = await client.query<{
      refund_id: string;
      provider_payment_id: string;
      created_at: Date | string;
      older_than_24h: boolean;
    }>(
      `SELECT refund_id, provider_payment_id, created_at, older_than_24h
       FROM app.operator_refund_stuck($1 * interval '1 minute', 50)`,
      [minAgeMinutes]
    );
    rows = res.rows;
  } finally {
    client?.release();
  }

  for (const row of rows) {
    summary.checked++;
    const isOlderThan24h = row.older_than_24h;

    let lookupStatus: string | null = null;
    let lookupFailed = false;

    try {
      const payment = await getPortOnePayment(row.provider_payment_id);
      lookupStatus = payment.status;
    } catch {
      lookupFailed = true;
    }

    let markClient: PoolClient | undefined;
    try {
      markClient = await pool.connect();
      await markClient.query('SELECT app.operator_refund_mark_checked($1::uuid)', [row.refund_id]);
    } catch {
      // 실패해도 다음 단계로 진행한다
    } finally {
      markClient?.release();
    }

    let finishOutcome: 'SUCCEEDED' | 'REJECTED' | 'STUCK' | null = null;
    let failureReason: string | null = null;

    if (lookupFailed) {
      if (isOlderThan24h) {
        finishOutcome = 'STUCK';
        failureReason = 'LOOKUP_FAILED';
      }
    } else if (lookupStatus === 'CANCELLED') {
      finishOutcome = 'SUCCEEDED';
    } else if (lookupStatus === 'PAID') {
      if (isOlderThan24h) {
        finishOutcome = 'REJECTED';
        failureReason = 'NOT_CANCELLED_24H';
      }
    } else {
      finishOutcome = 'STUCK';
      failureReason = `PG_STATUS_${lookupStatus}`;
    }

    if (finishOutcome !== null) {
      let finishClient: PoolClient | undefined;
      try {
        finishClient = await pool.connect();
        const finishRes = await finishClient.query<{ result: string }>(
          'SELECT app.operator_refund_finish($1::uuid, $2::text, $3::text, $4::text) AS result',
          [row.refund_id, finishOutcome, null, failureReason]
        );
        const result = finishRes.rows[0]?.result;
        if (result === 'COMPLETED') summary.completed++;
        else if (result === 'FAILED') summary.failed++;
        else if (result === 'STUCK') summary.stuck++;
      } catch {
        // 한 건이 실패해도 다음 건으로 넘어간다
      } finally {
        finishClient?.release();
      }
    }
  }

  return summary;
}
