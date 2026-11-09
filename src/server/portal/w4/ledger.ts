import type { PoolClient } from 'pg';
import type { PortalLedgerDto, PortalSessionContext } from './types';
import { parsePaginationParams } from './queries';

export async function listPortalLedger(
  client: PoolClient,
  session: PortalSessionContext,
  params: Record<string, any>
): Promise<{ rows: PortalLedgerDto[]; total: number }> {
  const { limit, offset } = parsePaginationParams(params);
  const rowsRes = await client.query(
    `SELECT id, party_id, due_date, original_amount_krw, status, created_at
     FROM app.open_item
     WHERE company_id = $1 AND party_id = $2
     ORDER BY created_at DESC
     LIMIT $3 OFFSET $4`,
    [session.companyId, session.partyId, limit, offset]
  );

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM app.open_item
     WHERE company_id = $1 AND party_id = $2`,
    [session.companyId, session.partyId]
  );

  return {
    rows: rowsRes.rows,
    total: countRes.rows[0]?.count || 0,
  };
}
