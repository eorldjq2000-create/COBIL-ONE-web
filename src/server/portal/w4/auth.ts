import type { PoolClient } from 'pg';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import type { AuthUser } from '@/server/auth/types';
import { HttpError } from '@/server/http/errors';
import type { PortalSessionContext } from './types';

export async function verifyPortalAuth(token: string): Promise<AuthUser> {
  return await verifyAccessToken(token);
}

export async function resolvePortalPrincipal(
  client: PoolClient,
  authUserId: string,
  req?: Request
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
     WHERE pp.auth_user_id = $1`,
    [authUserId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(403, 'FORBIDDEN', '활성 포털 계정(principal)이 없습니다');
  }

  const requestedPrincipalId = req?.headers.get('x-portal-principal-id');
  const requestedCompanyId = req?.headers.get('x-company-id');

  let candidates = result.rows;
  if (requestedPrincipalId) {
    candidates = candidates.filter((r) => r.principal_id === requestedPrincipalId);
    if (candidates.length === 0) {
      throw new HttpError(403, 'FORBIDDEN', '지정된 포털 계정에 접근할 수 없습니다');
    }
  } else if (requestedCompanyId) {
    const matched = candidates.filter((r) => r.company_id === requestedCompanyId);
    if (matched.length > 0) {
      candidates = matched;
    }
  }

  const selected = candidates.find((r) => r.status === 'ACTIVE');
  if (!selected) {
    throw new HttpError(403, 'FORBIDDEN', '비활성화되었거나 정지된 포털 계정입니다');
  }

  return {
    principalId: selected.principal_id,
    companyId: selected.company_id,
    partyId: selected.party_id,
    authUserId: selected.auth_user_id,
    status: selected.status,
    partyName: selected.party_name || '',
    companyName: selected.company_name || '',
  };
}
