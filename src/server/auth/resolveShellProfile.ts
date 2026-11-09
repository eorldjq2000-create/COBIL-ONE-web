import { getPool } from '@/server/db/pool';
import { HttpError } from '@/server/http/errors';
import { resolveIdentity } from './resolveIdentity';
import { readCompanyProfile } from './readCompanyProfile';

// 구 API의 회사 코드도 v2와 같은 서버 소속·권한으로만 결정한다.
export async function resolveShellProfile(authUserId: string, headers: Headers) {
  const companyId = headers.get('x-company-id');
  const company_code = headers.get('x-company-code');
  const forbidden = () => new HttpError(403, 'FORBIDDEN', '선택한 회사의 활성 소속이 없습니다.');
  if (companyId === '' || company_code === '') throw forbidden();

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    const identity = await resolveIdentity(client, authUserId);
    const candidates = identity.memberships.filter(membership =>
      membership.status === 'ACTIVE' && (!companyId || membership.companyId === companyId));
    for (const membership of candidates) {
      await client.query('SELECT app.begin_request($1::uuid,$2::uuid,NULL)', [authUserId, membership.companyId]);
      const company = await client.query('SELECT company_code AS code FROM app.company WHERE id=$1', [membership.companyId]);
      if (!company.rows[0]) throw forbidden();
      if (company_code && company.rows[0].code !== company_code) continue;
      const profile = await readCompanyProfile(client, membership.companyId, membership.memberId);
      if (profile.company.status !== 'ACTIVE' || profile.member.status !== 'ACTIVE') throw forbidden();
      await client.query('COMMIT');
      return profile;
    }
    throw forbidden();
  } catch (error) {
    // 인증 실패를 다른 인증 경로로 우회하지 않는다. 연결이 끊겨도 원래 오류를 유지한다.
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
