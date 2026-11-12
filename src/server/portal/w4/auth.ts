import type { PoolClient } from 'pg';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import type { AuthUser } from '@/server/auth/types';
import { HttpError } from '@/server/http/errors';
import type { PortalSessionContext } from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function verifyPortalAuth(token: string): Promise<AuthUser> {
  return await verifyAccessToken(token);
}

export async function resolvePortalPrincipal(
  client: PoolClient,
  authUserId: string,
  req?: Request
): Promise<PortalSessionContext> {
  if (!authUserId || !UUID_RE.test(authUserId)) {
    throw new HttpError(403, 'FORBIDDEN', '활성 포털 계정(principal)이 없습니다');
  }

  const rawPrincipal = req?.headers.get('x-portal-principal-id') || null;
  if (rawPrincipal && !UUID_RE.test(rawPrincipal)) {
    throw new HttpError(403, 'FORBIDDEN', '지정된 포털 계정에 접근할 수 없습니다');
  }
  const principalId = rawPrincipal && UUID_RE.test(rawPrincipal) ? rawPrincipal : null;

  const rawCompany = req?.headers.get('x-company-id') || null;
  const companyId = rawCompany && UUID_RE.test(rawCompany) ? rawCompany : null;

  let res;
  try {
    res = await client.query('SELECT app.portal_begin_request($1, $2, $3) AS s', [
      authUserId,
      principalId,
      companyId,
    ]);
  } catch (err: any) {
    if (err?.code === '42501') {
      const msg = String(err.message || '');
      if (msg.includes('PORTAL_NO_PRINCIPAL')) {
        throw new HttpError(403, 'FORBIDDEN', '활성 포털 계정(principal)이 없습니다');
      }
      if (msg.includes('PORTAL_PRINCIPAL_FORBIDDEN')) {
        throw new HttpError(403, 'FORBIDDEN', '지정된 포털 계정에 접근할 수 없습니다');
      }
      if (msg.includes('PORTAL_PRINCIPAL_INACTIVE')) {
        throw new HttpError(403, 'FORBIDDEN', '비활성화되었거나 정지된 포털 계정입니다');
      }
    }
    throw err;
  }

  return res.rows[0].s as PortalSessionContext;
}
