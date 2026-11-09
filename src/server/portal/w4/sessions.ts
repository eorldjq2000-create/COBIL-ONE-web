import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalSessionContext } from './types';

export async function validatePortalSession(
  client: PoolClient,
  principalId: string
): Promise<boolean> {
  const result = await client.query(
    `SELECT status FROM app.portal_principal WHERE id = $1`,
    [principalId]
  );
  if (result.rows.length === 0) return false;
  return result.rows[0].status === 'ACTIVE';
}

export async function getPrincipalSessionById(
  client: PoolClient,
  principalId: string,
  authUserId: string
): Promise<PortalSessionContext> {
  const result = await client.query(
    `SELECT pp.id AS principal_id,
            pp.company_id,
            pp.party_id,
            pp.auth_user_id,
            pp.status,
            p.legal_name AS party_name,
            c.legal_name AS company_name
     FROM app.portal_principal pp
     JOIN app.party p ON p.id = pp.party_id AND p.company_id = pp.company_id
     JOIN app.company c ON c.id = pp.company_id
     WHERE pp.id = $1 AND pp.auth_user_id = $2`,
    [principalId, authUserId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(403, 'FORBIDDEN', '지정된 포털 계정을 찾을 수 없습니다');
  }

  const row = result.rows[0];
  if (row.status !== 'ACTIVE') {
    throw new HttpError(403, 'FORBIDDEN', '비활성화된 포털 계정입니다');
  }

  return {
    principalId: row.principal_id,
    companyId: row.company_id,
    partyId: row.party_id,
    authUserId: row.auth_user_id,
    status: row.status,
    partyName: row.party_name || '',
    companyName: row.company_name || '',
  };
}
