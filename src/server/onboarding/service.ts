import { createHash } from 'node:crypto';
import { getPool } from '@/server/db/pool';
import { HttpError } from '@/server/http/errors';
import type { InviteAcceptance } from '@/server/invites/service';
import type { OnboardingIdentity } from './bootstrap';
import type { CompanyOnboardingInput, JoinOnboardingInput } from './schema';

export async function joinCompany(input: JoinOnboardingInput, identity: OnboardingIdentity, key: string) {
  const hash = createHash('sha256').update(JSON.stringify(input)).digest();
  const tokenHash = createHash('sha256').update(input.token).digest();
  let result;
  try {
    result = await getPool().query<{ result: InviteAcceptance }>(
      'SELECT app.join_company($1::uuid,$2::uuid,$3::bytea,$4::bytea,$5::text,$6::text,$7::text,$8::boolean) AS result',
      [identity.id, key, hash, tokenHash, identity.email, input.display_name, input.company_code ?? null, input.agree_marketing]);
  } catch (error) {
    if ((error as { code?: string })?.code === '23505') throw new HttpError(409, 'CONFLICT', '같은 작업 키에 다른 입력값이 있습니다');
    throw error;
  }
  if (!result.rows[0]?.result.ok) throw new HttpError(400, 'INVITE_INVALID', '유효하지 않은 초대입니다');
  return result.rows[0].result;
}

export async function createCompany(_input: CompanyOnboardingInput, _identity: OnboardingIdentity, _key: string): Promise<never> {
  // B의 확정 무료 권리·좌석 및 AD 감사 SQL 인계 전에는 부분 회사를 만들지 않는다.
  throw new HttpError(503, 'ONBOARDING_POLICY_PENDING', '회사 생성은 준비 중입니다. 입력값을 보관하고 다시 시도하세요');
}
