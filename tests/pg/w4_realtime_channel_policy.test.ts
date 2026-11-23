import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { adminConfig, cleanupTestDb, initTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';

describe('PGR34-RT: realtime channel policy (w4_realtime_channel_policy)', () => {
  let env: TestEnv;
  let client: Client;

  beforeAll(async () => {
    env = await initTestDb('w4_realtime_channel_policy');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    // 1. 가짜 Supabase 객체 생성
    await client.query(`
      create schema if not exists realtime;
      create table if not exists realtime.messages(
        id bigserial primary key,
        topic text not null,
        extension text not null,
        payload jsonb
      );
      alter table realtime.messages enable row level security;
      create schema if not exists auth;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create or replace function realtime.topic() returns text language sql stable as $$
        select current_setting('realtime.topic', true)
      $$;
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then
          create role authenticated nologin;
        end if;
      end $$;
      grant usage on schema realtime to authenticated;
      grant select, insert on realtime.messages to authenticated;
      grant execute on function realtime.topic() to authenticated;
      grant execute on function auth.uid() to authenticated;
    `);

    // 2. 0041 마이그레이션 적용 (정책 생성)
    const migrationPath = path.resolve(process.cwd(), 'db/migrations/0041_realtime_channel_policy.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    await client.query(sql);

    // 3. 테스트용 메시지 사전 삽입
    await client.query(`
      insert into realtime.messages (topic, extension, payload) values
        ('company:' || $1, 'broadcast', '{"event":"A_broadcast"}'),
        ('company:' || $2, 'broadcast', '{"event":"B_broadcast"}'),
        ('company:' || $1, 'presence', '{"event":"A_presence"}')
    `, [env.seed.companyAId, env.seed.companyBId]);
  });

  afterAll(async () => {
    if (client) await client.end();
    if (env) await cleanupTestDb(env.testDbName);
  });

  it('(a) 함수 직접 호출: 회사 활성 구성원은 true', async () => {
    const res = await client.query(
      `select app.realtime_can_read_company_topic('company:' || $1, $2::uuid) as allowed`,
      [env.seed.companyAId, env.seed.userAId]
    );
    expect(res.rows[0].allowed).toBe(true);
  });

  it('(b) 다른 회사 및 잘못된 형식의 토픽은 false 반환 (에러 없음)', async () => {
    const testCases = [
      'company:' + env.seed.companyBId,
      'company:',
      'company:abc',
      'other:' + env.seed.companyAId,
      null,
    ];
    for (const topic of testCases) {
      const res = await client.query(
        `select app.realtime_can_read_company_topic($1, $2::uuid) as allowed`,
        [topic, env.seed.userAId]
      );
      expect(res.rows[0].allowed).toBe(false);
    }
  });

  it('(c) 회원/멤버십/회사 상태 변경 시 false, 원복 시 true', async () => {
    const checkA = async () => {
      const r = await client.query(
        `select app.realtime_can_read_company_topic('company:' || $1, $2::uuid) as allowed`,
        [env.seed.companyAId, env.seed.userAId]
      );
      return r.rows[0].allowed;
    };

    // 1. membership.status = 'SUSPENDED' (INVITED, ACTIVE, SUSPENDED, ENDED)
    await client.query(
      `update app.membership set status = 'SUSPENDED' where member_id = $1 and company_id = $2`,
      [env.seed.memberAId, env.seed.companyAId]
    );
    expect(await checkA()).toBe(false);
    await client.query(
      `update app.membership set status = 'ACTIVE' where member_id = $1 and company_id = $2`,
      [env.seed.memberAId, env.seed.companyAId]
    );
    expect(await checkA()).toBe(true);

    // 2. valid_to = current_date - 1 (어제, valid_from <= valid_to 만족을 위해 함께 조정)
    await client.query(
      `update app.membership set valid_from = current_date - 2, valid_to = current_date - 1 where member_id = $1 and company_id = $2`,
      [env.seed.memberAId, env.seed.companyAId]
    );
    expect(await checkA()).toBe(false);
    await client.query(
      `update app.membership set valid_from = current_date, valid_to = null where member_id = $1 and company_id = $2`,
      [env.seed.memberAId, env.seed.companyAId]
    );
    expect(await checkA()).toBe(true);

    // 3. company status = 'SUSPENDED'
    await client.query(`update app.company set status = 'SUSPENDED' where id = $1`, [env.seed.companyAId]);
    expect(await checkA()).toBe(false);
    await client.query(`update app.company set status = 'ACTIVE' where id = $1`, [env.seed.companyAId]);
    expect(await checkA()).toBe(true);

    // 4. member status = 'INACTIVE'
    await client.query(`update app.member set status = 'INACTIVE' where id = $1`, [env.seed.memberAId]);
    expect(await checkA()).toBe(false);
    await client.query(`update app.member set status = 'ACTIVE' where id = $1`, [env.seed.memberAId]);
    expect(await checkA()).toBe(true);
  });

  it('(d) 정책 동작: authenticated 역할로 본인 회사 broadcast만 1건 조회', async () => {
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE authenticated');
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [env.seed.userAId]);
      await client.query(`SELECT set_config('realtime.topic', $1, true)`, [`company:${env.seed.companyAId}`]);

      const res = await client.query('SELECT topic, extension FROM realtime.messages');
      expect(res.rows).toHaveLength(1);
      expect(res.rows[0].topic).toBe(`company:${env.seed.companyAId}`);
      expect(res.rows[0].extension).toBe('broadcast');
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('(e) 정책 동작: authenticated 역할로 INSERT 시 권한 오류 발생', async () => {
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE authenticated');
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [env.seed.userAId]);
      await client.query(`SELECT set_config('realtime.topic', $1, true)`, [`company:${env.seed.companyAId}`]);

      let insertError: any = null;
      try {
        await client.query(
          `INSERT INTO realtime.messages (topic, extension, payload) VALUES ($1, 'broadcast', '{}')`,
          [`company:${env.seed.companyAId}`]
        );
      } catch (err) {
        insertError = err;
      }
      expect(insertError).not.toBeNull();
      expect(insertError.code).toBe('42501');
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('(f) authenticated 는 app 스키마 USAGE 없이 정책으로만 조회한다(저장된 정책은 OID 로 묶임)', async () => {
    const { rows } = await client.query(`select has_schema_privilege('authenticated', 'app', 'USAGE') as u`);
    expect(rows[0].u).toBe(false);
  });
});
