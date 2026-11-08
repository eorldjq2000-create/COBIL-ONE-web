import type { PoolClient } from 'pg';
import type { AuthUser } from './types';
import { resolveIdentity } from './resolveIdentity';
import { readCompanyProfile } from './readCompanyProfile';
import { HttpError } from '@/server/http/errors';
import { meSchema, type MeProfile } from '@/lib/v2/profile';
import { profileNeedsMfa } from '@/lib/v2/profilePermissions';

export async function readMeProfile(client: PoolClient, user: AuthUser, selectedCompany: string | null): Promise<MeProfile> {
  const identity = await resolveIdentity(client, user.id);
  if (selectedCompany && !identity.memberships.some(membership => membership.companyId === selectedCompany)) {
    throw new HttpError(403, 'FORBIDDEN', '선택한 회사의 소속이 없습니다');
  }
  const companies: MeProfile['companies'] = [];
  const memberships: MeProfile['memberships'] = [];
  let profile: MeProfile['profile'] = null;
  for (const companyId of [...new Set(identity.memberships.map(membership => membership.companyId))]) {
    await client.query('SAVEPOINT company_profile');
    try {
      await client.query('SELECT app.begin_request($1::uuid,$2::uuid,NULL)', [user.id, companyId]);
      const current = identity.memberships.filter(membership => membership.companyId === companyId);
      const data = await readCompanyProfile(client, companyId, current[0].memberId);
      companies.push({ id: companyId, code: data.company.code, name: data.company.name, memberId: data.member.id });
      memberships.push(...current);
      if (companyId === selectedCompany || (!selectedCompany && !profile)) profile = data;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT company_profile');
      if (!['42501', 'INACTIVE_MEMBERSHIP'].includes((error as { code?: string }).code ?? '') || companyId === selectedCompany) throw error;
    }
    await client.query('RELEASE SAVEPOINT company_profile');
  }
  if (selectedCompany && !profile) throw new HttpError(403, 'FORBIDDEN', '활성 소속이 없습니다');
  const aal = user.payload.aal === 'aal2' ? 'aal2' : 'aal1';
  const isPlatformOperator = identity.operator?.status === 'ACTIVE';
  return meSchema.parse({
    authUserId: user.id, isPlatformOperator, operatorMfaOk: isPlatformOperator && aal === 'aal2',
    aal, requiresMfa: isPlatformOperator || (profile ? profileNeedsMfa(profile) : false),
    memberships, companies, currentCompanyId: profile?.company.id ?? null, profile,
  });
}
