import type { PoolClient } from 'pg';
import type { CompanyProfile } from '@/lib/v2/profile';

const KNOWN_MODULES = [
  'core', 'scm', 'production', 'sales', 'finance', 'hr', 'approval', 'qms',
  'addon_bank', 'addon_hometax',
] as const;

export async function readProfileSubscription(
  client: PoolClient,
  companyId: string
): Promise<CompanyProfile['subscription']> {
  const result = await client.query(
    `SELECT s.id, s.status, s.plan_version_id, s.starts_on::text, s.ends_on::text, p.plan_code,
       p.features->'maxStaff' AS max_staff, p.features->'maxLists' AS max_lists,
       (SELECT pay.status FROM app.payment pay
        JOIN app.subscription_invoice inv ON inv.id = pay.subscription_invoice_id AND inv.company_id = pay.company_id
        WHERE inv.company_id = s.company_id AND inv.subscription_id = s.id
          AND inv.cancelled_at IS NULL AND pay.cancelled_at IS NULL
        ORDER BY pay.created_at DESC, pay.id DESC LIMIT 1) AS payment_status
     FROM app.subscription s
     JOIN app.plan_version p ON p.id = s.plan_version_id AND p.company_id = s.company_id
     WHERE s.company_id = $1 AND s.cancelled_at IS NULL AND p.cancelled_at IS NULL
       AND s.starts_on <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date
     ORDER BY s.starts_on DESC, s.created_at DESC, s.id DESC LIMIT 1`,
    [companyId]
  );
  const row = result.rows[0];
  if (!row) return null;

  const entitlements = await client.query(
    `SELECT feature_code, valid_to, limit_value,
       valid_from <= CURRENT_TIMESTAMP AND (valid_to IS NULL OR valid_to > CURRENT_TIMESTAMP) AS active
     FROM app.entitlement
     WHERE company_id = $1 AND subscription_id = $2 AND cancelled_at IS NULL
       AND valid_from <= CURRENT_TIMESTAMP
     ORDER BY valid_from, id`,
    [companyId, row.id]
  );

  const today = (
    await client.query(`SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date::text AS today`)
  ).rows[0].today;
  const expired = row.ends_on !== null && row.ends_on < today;
  const status = expired ? 'EXPIRED' : row.status;
  const available = status === 'ACTIVE' || status === 'TRIAL';
  const modules: NonNullable<CompanyProfile['subscription']>['modules'] = {};

  const limit = (value: unknown): number | null =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

  let maxStaff = limit(row.max_staff);
  let maxLists = limit(row.max_lists);

  for (const entitlement of entitlements.rows) {
    const active = available && entitlement.active;
    const cap = entitlement.limit_value === null ? null : Number(entitlement.limit_value);
    if (entitlement.feature_code === 'maxStaff' && active) {
      maxStaff = limit(cap);
    } else if (entitlement.feature_code === 'maxLists' && active) {
      maxLists = limit(cap);
    } else if (KNOWN_MODULES.includes(entitlement.feature_code as any)) {
      modules[entitlement.feature_code] = {
        status: active ? (status === 'TRIAL' ? 'TRIAL' : 'ACTIVE') : 'EXPIRED',
        expiresAt:
          entitlement.valid_to?.toISOString() ??
          (row.ends_on ? `${row.ends_on}T23:59:59.999+09:00` : null),
      };
    }
  }

  return {
    id: row.id,
    status,
    planCode: row.plan_code,
    planVersionId: row.plan_version_id,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    paymentStatus: row.payment_status,
    maxStaff,
    maxLists,
    modules,
  };
}
