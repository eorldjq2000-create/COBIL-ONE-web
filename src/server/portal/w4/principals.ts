import type { PoolClient } from 'pg';
import type { PortalMeDto, PortalSessionContext } from './types';
import { getPortalShowLedger } from './settings';

export async function getPrincipalProfile(
  client: PoolClient,
  session: PortalSessionContext
): Promise<PortalMeDto> {
  const result = await client.query(
    `SELECT pp.id AS principal_id,
            pp.company_id,
            c.legal_name AS company_name,
            pp.party_id,
            p.legal_name AS party_name,
            pp.auth_user_id,
            pp.status,
            pp.display_name
     FROM app.portal_principal pp
     JOIN app.party p ON p.id = pp.party_id AND p.company_id = pp.company_id
     JOIN app.company c ON c.id = pp.company_id
     WHERE pp.id = $1 AND pp.company_id = $2`,
    [session.principalId, session.companyId]
  );

  const row = result.rows[0];
  return {
    principal_id: row.principal_id,
    company_id: row.company_id,
    company_name: row.company_name || '',
    party_id: row.party_id,
    party_name: row.party_name || '',
    auth_user_id: row.auth_user_id,
    status: row.status,
    email: session.email,
    name: row.display_name ?? '',
    settings: {
      show_ledger: await getPortalShowLedger(client, session.companyId),
    },
  };
}

export async function listPrincipalsForAuthUser(
  client: PoolClient,
  authUserId: string
): Promise<PortalMeDto[]> {
  const result = await client.query(
    `SELECT pp.id AS principal_id,
            pp.company_id,
            c.legal_name AS company_name,
            pp.party_id,
            p.legal_name AS party_name,
            pp.auth_user_id,
            pp.status,
            pp.display_name
     FROM app.portal_principal pp
     JOIN app.party p ON p.id = pp.party_id AND p.company_id = pp.company_id
     JOIN app.company c ON c.id = pp.company_id
     WHERE pp.auth_user_id = $1 AND pp.status = 'ACTIVE'`,
    [authUserId]
  );

  return result.rows.map((row) => ({
    principal_id: row.principal_id,
    company_id: row.company_id,
    company_name: row.company_name || '',
    party_id: row.party_id,
    party_name: row.party_name || '',
    auth_user_id: row.auth_user_id,
    status: row.status,
    name: row.display_name ?? '',
    settings: {
      show_ledger: true,
    },
  }));
}
