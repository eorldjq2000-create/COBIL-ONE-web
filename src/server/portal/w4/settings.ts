import type { PoolClient } from 'pg';

export const PORTAL_SHOW_LEDGER_KEY = 'portal.show_ledger';

export async function getPortalShowLedger(client: PoolClient, companyId: string): Promise<boolean> {
  const res = await client.query(
    `SELECT value FROM app.company_setting
     WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL
     ORDER BY effective_from DESC LIMIT 1`,
    [companyId, PORTAL_SHOW_LEDGER_KEY]
  );
  if (res.rows.length === 0) return true;
  const val = res.rows[0].value;
  return val?.show_ledger === false ? false : true;
}

export async function setPortalShowLedger(
  client: PoolClient,
  companyId: string,
  show: boolean
): Promise<{ show_ledger: boolean }> {
  const current = await client.query(
    `SELECT id FROM app.company_setting
     WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL`,
    [companyId, PORTAL_SHOW_LEDGER_KEY]
  );
  for (const row of current.rows) {
    await client.query(
      `SELECT app.manage_company_setting('CANCEL', $1, $2, '{}'::jsonb, $3)`,
      [companyId, PORTAL_SHOW_LEDGER_KEY, row.id]
    );
  }
  await client.query(
    `SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)`,
    [companyId, PORTAL_SHOW_LEDGER_KEY, JSON.stringify({ show_ledger: show })]
  );
  return { show_ledger: show };
}
