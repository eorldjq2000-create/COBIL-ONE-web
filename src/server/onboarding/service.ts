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

export interface CompanyCreationResult {
  ok: boolean;
  company_id: string;
  member_id: string;
  membership_id: string;
}

export async function createCompany(input: CompanyOnboardingInput, identity: OnboardingIdentity, key: string): Promise<CompanyCreationResult> {
  const hash = createHash('sha256').update(JSON.stringify(input)).digest();
  let result;
  try {
    result = await getPool().query<{ result: CompanyCreationResult }>(
      'SELECT app.create_company($1::uuid,$2::uuid,$3::bytea,$4::text,$5::text,$6::text,$7::boolean) AS result',
      [identity.id, key, hash, identity.email, input.company_name, input.display_name, input.agree_marketing]);
  } catch (error) {
    if ((error as { code?: string })?.code === '23505') throw new HttpError(409, 'CONFLICT', '같은 작업 키에 다른 입력값이 있습니다');
    throw error;
  }
  if (!result.rows[0]?.result?.ok) throw new HttpError(400, 'ONBOARDING_FAILED', '회사 생성을 완료할 수 없습니다');
  return result.rows[0].result;
}
