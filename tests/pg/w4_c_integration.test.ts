import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { openInvites, closeInvites, type InviteEnv } from './fixtures/pgr4_i_db';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { GET } from '../../src/app/api/v2/me/flags/route';

describe('W4 company feature flags: real PG + HTTP', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });
  async function flags(companyId = env.seed.companyAId, userId = env.seed.userAId) {
    return GET(new Request('http://localhost/api/v2/me/flags', {
      headers: { authorization: `Bearer ${await createTestToken(userId)}`, 'x-company-id': companyId },
    }));
  }
  it('인증과 회사 격리를 강제한다', async () => {
    expect((await GET(new Request('http://localhost/api/v2/me/flags'))).status).toBe(401);
    expect((await flags(env.seed.companyBId)).status).toBe(403);
    expect((await flags(randomUUID())).status).toBe(403);
  });
  it('정의한 boolean만 반환하고 비밀 설정과 잘못된 타입은 내보내지 않는다', async () => {
    await env.admin.query(`INSERT INTO app.company_setting (company_id,setting_key,value,effective_from)
      VALUES ($1,'feature_flags',$2::jsonb,clock_timestamp()-interval '1 second')`,
    [env.seed.companyAId, JSON.stringify({ isAutoScrapingReady: true, isAutoPayReady: 'true', privateSetting: true })]);
    const response = await flags();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ flags: { isAutoScrapingReady: true }, status: 'configured' });
    expect(response.headers.get('cache-control')).toContain('no-store');
  });
  it('부재는 빈 flags이고 DB 조회 실패와 구별된다', async () => {
    const response = await flags(env.seed.companyBId, env.seed.userBId);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ flags: {}, status: 'absent' });
  });
});
