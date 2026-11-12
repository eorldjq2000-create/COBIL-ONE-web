import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { linkW4Modules, type LinkId } from '@/lib/subscription/moduleLinks';

export async function isLinkEnabled(
  client: Pick<PoolClient, 'query'>,
  companyId: string,
  linkId: LinkId
): Promise<boolean> {
  const w4 = linkW4Modules(linkId);
  const result = await client.query<{ n: number }>(
    `SELECT count(DISTINCT module_id)::int AS n
     FROM app.company_feature_module
     WHERE company_id = $1
       AND module_id = ANY($2::text[])
       AND enabled
       AND access_mode = 'ON'`,
    [companyId, w4]
  );
  if (!result.rows.length) return false;
  return result.rows[0].n === w4.length;
}

export async function requireLink(
  client: Pick<PoolClient, 'query'>,
  companyId: string,
  linkId: LinkId
): Promise<void> {
  const enabled = await isLinkEnabled(client, companyId, linkId);
  if (!enabled) {
    throw new HttpError(409, 'LINK_DISABLED', '이 기능에 필요한 모듈을 모두 보유해야 합니다');
  }
}
