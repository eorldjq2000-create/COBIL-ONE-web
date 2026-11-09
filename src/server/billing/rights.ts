import type { PoolClient } from 'pg';
import type { RightsDTO } from './types';
import { readProfileSubscription } from './profile';

export async function fetchBillingRights(
  client: PoolClient,
  companyId: string,
  memberId: string
): Promise<RightsDTO> {
  const subscription = await readProfileSubscription(client, companyId);

  let seatAssigned = false;
  if (subscription) {
    const seatRes = await client.query(
      `SELECT EXISTS (
         SELECT 1 FROM app.seat_assignment
         WHERE company_id = $1 AND member_id = $2 AND subscription_id = $3
           AND cancelled_at IS NULL
           AND assigned_at <= CURRENT_TIMESTAMP
           AND (released_at IS NULL OR released_at > CURRENT_TIMESTAMP)
       ) AS assigned`,
      [companyId, memberId, subscription.id]
    );
    seatAssigned = Boolean(seatRes.rows[0]?.assigned);
  }

  const tokenRes = await client.query(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`,
    [companyId]
  );
  const aiTokenBalance = Number(tokenRes.rows[0]?.balance ?? 0);

  return {
    companyId,
    memberId,
    subscription,
    seatAssigned,
    modules: subscription?.modules ?? {},
    maxStaff: subscription?.maxStaff ?? null,
    maxLists: subscription?.maxLists ?? null,
    aiTokenBalance,
  };
}
