import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { checkAnalyticsAuthz } from '../authz';

export interface AnalyticsSignal {
  company_id: string;
  cache_key: string;
  latest_event_at: string;
  has_changed: boolean;
}

export function computeAnalyticsCacheKey(params: {
  userId: string;
  companyId: string;
  branchId?: string | null;
  permissions: { canSales: boolean; canFinance: boolean };
  period?: string;
}): string {
  const raw = [
    params.companyId,
    params.branchId || 'all',
    params.userId,
    params.permissions.canSales ? 's1' : 's0',
    params.permissions.canFinance ? 'f1' : 'f0',
    params.period || 'current',
  ].join(':');

  return createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export async function getAnalyticsSignals(
  client: PoolClient,
  companyId: string,
  memberId: string,
  userBranchId?: string | null,
  sinceUtc?: string
): Promise<AnalyticsSignal> {
  const authz = await checkAnalyticsAuthz(client, companyId, memberId, userBranchId);
  const effectiveBranch = authz.isBranchUser ? userBranchId : null;

  const cacheKey = computeAnalyticsCacheKey({
    userId: memberId,
    companyId,
    branchId: effectiveBranch,
    permissions: { canSales: authz.canSales, canFinance: authz.canFinance },
  });

  const res = await client.query(
    `SELECT max(updated_at)::text AS latest_at
     FROM (
       SELECT max(updated_at) AS updated_at FROM app.sales_order WHERE company_id = $1 AND ($2::uuid IS NULL OR branch_id = $2::uuid)
       UNION ALL
       SELECT max(updated_at) AS updated_at FROM app.production_order WHERE company_id = $1 AND ($2::uuid IS NULL OR branch_id = $2::uuid)
       UNION ALL
       SELECT max(updated_at) AS updated_at FROM app.expense_claim WHERE company_id = $1 AND ($2::uuid IS NULL OR branch_id = $2::uuid)
     ) t`,
    [companyId, effectiveBranch]
  );

  const latestAt = res.rows[0]?.latest_at || new Date(0).toISOString();
  let hasChanged = true;
  if (sinceUtc) {
    hasChanged = new Date(latestAt).getTime() > new Date(sinceUtc).getTime();
  }

  return {
    company_id: companyId,
    cache_key: cacheKey,
    latest_event_at: latestAt,
    has_changed: hasChanged,
  };
}
