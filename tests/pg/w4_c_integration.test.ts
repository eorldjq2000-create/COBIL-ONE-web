import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { openInvites, closeInvites, asApp, writeCounts, type InviteEnv } from './fixtures/pgr4_i_db';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { GET } from '../../src/app/api/v2/me/flags/route';
import { closePool, setPool } from '../../src/server/db/pool';

describe('W4 company feature flags: real PG + HTTP', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });
  async function flags(companyId = env.seed.companyAId, user_id = env.seed.userAId) {
    return GET(new Request('http://localhost/api/v2/me/flags', {
      headers: { authorization: `Bearer ${await createTestToken(user_id)}`, 'x-company-id': companyId },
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
    // modules 내용은 tests/pg/wl4_modules.test.ts·wl4_modules_routes.test.ts 가 검사한다
    expect(await response.json()).toEqual({ flags: { isAutoScrapingReady: true }, status: 'configured', modules: expect.any(Object), readOnly: false });
    expect(response.headers.get('cache-control')).toContain('no-store');
  });
  it('부재는 빈 flags이고 DB 조회 실패와 구별된다', async () => {
    const response = await flags(env.seed.companyBId, env.seed.userBId);
    expect(response.status).toBe(200);
    // modules 내용은 tests/pg/wl4_modules.test.ts·wl4_modules_routes.test.ts 가 검사한다
    expect(await response.json()).toEqual({ flags: {}, status: 'absent', modules: expect.any(Object), readOnly: false });
  });

  it('읽기 전용 모듈이 있으면 readOnly true, 늘 켜짐 모듈만이면 false', async () => {
    try {
      await env.admin.query(
        "INSERT INTO app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at) VALUES ($1, 'C', true, 'READ_ONLY', clock_timestamp()) ON CONFLICT (company_id, module_id) DO UPDATE SET access_mode = 'READ_ONLY'",
        [env.seed.companyAId]
      );
      const res1 = await flags();
      expect((await res1.json()).readOnly).toBe(false);

      await env.admin.query(
        "INSERT INTO app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at) VALUES ($1, 'I', true, 'READ_ONLY', clock_timestamp()) ON CONFLICT (company_id, module_id) DO UPDATE SET access_mode = 'READ_ONLY'",
        [env.seed.companyAId]
      );
      const res2 = await flags();
      expect((await res2.json()).readOnly).toBe(true);
    } finally {
      await env.admin.query(
        "UPDATE app.company_feature_module SET access_mode = 'ON' WHERE company_id = $1 AND module_id IN ('C', 'I')",
        [env.seed.companyAId]
      );
    }
  });

  it('실제 DB 연결 장애를 플래그 부재나 성공으로 감추지 않고 쓰기는 0이다', async () => {
    const before = await writeCounts(env);
    await closePool();
    setPool({ database: env.database, port: 1, connectionTimeoutMillis: 500 });
    try {
      const response = await flags();
      expect(response.status).toBe(503);
      expect((await response.json()).status).not.toBe('absent');
      expect(await writeCounts(env)).toEqual(before);
    } finally { await closePool(); setPool({ database: env.database }); }
  });

  it('온보딩 재시도 테이블은 RLS FORCE이며 앱의 직접 읽기·쓰기를 허용하지 않는다', async () => {
    const state = await env.admin.query(`SELECT relrowsecurity,relforcerowsecurity FROM pg_class
      WHERE oid='app.onboarding_request'::regclass`);
    expect(state.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    await expect(asApp(env, null, null, client => client.query('SELECT * FROM app.onboarding_request')))
      .rejects.toMatchObject({ code: '42501' });
    const functions = await env.admin.query(`SELECT has_function_privilege('public',
      'app.join_company(uuid,uuid,bytea,bytea,text,text,text,boolean)','EXECUTE') AS public_execute`);
    expect(functions.rows[0].public_execute).toBe(false);
  });
});
