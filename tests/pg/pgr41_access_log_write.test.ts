import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initPg32,
  api,
  countRows,
  withAdmin,
  Pg32Env,
} from './fixtures/pgr3_2_seed';
import { adminConfig } from './fixtures/pgr3_0_fixture';
import { closePool } from '../../src/server/db/pool';

describe('tests/pg/pgr41_access_log_write.test.ts — 개인정보 접속기록 쓰기 검증', () => {
  let env: Pg32Env;
  let contactId: string;

  beforeAll(async () => {
    env = await initPg32('pgr41acl');
    contactId = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.party_contact (id, company_id, party_id, name, valid_from)
         VALUES ($1, $2, $3, '홍길동', '2026-01-01')`,
        [contactId, env.seed.companyAId, env.seed.partyId]
      );
    });
  });

  afterAll(async () => {
    await closePool();
    if (env?.testDbName) {
      const admin = new Client({ ...adminConfig, database: 'postgres' });
      await admin.connect();
      await admin.query(`DROP DATABASE IF EXISTS ${env.testDbName} WITH (FORCE)`);
      await admin.end();
    }
  });

  it('개인정보 자원 단건 조회는 access_log 에 READ 1행을 남긴다', async () => {
    const res = await api('GET', 'party-contacts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: contactId,
    });
    expect(res.status).toBe(200);

    const rows = await withAdmin(env, async (c) => {
      const r = await c.query(
        `SELECT access_type, resource_type, resource_id, actor_id, request_id
         FROM app.access_log`
      );
      return r.rows;
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].access_type).toBe('READ');
    expect(rows[0].resource_type).toBe('party_contact');
    expect(rows[0].resource_id).toBe(contactId);
    expect(rows[0].actor_id).not.toBeNull();
    expect(typeof rows[0].request_id).toBe('string');
    expect(rows[0].request_id.length).toBeGreaterThan(0);
  });

  it('개인정보 자원 목록 조회는 요청당 LIST 1행(resource_id null)을 남긴다', async () => {
    const before = await countRows(env, 'access_log');
    const res = await api('GET', 'party-contacts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    expect(res.status).toBe(200);

    const after = await countRows(env, 'access_log');
    expect(after - before).toBe(1);

    const lastRow = await withAdmin(env, async (c) => {
      const r = await c.query(
        `SELECT access_type, resource_type, resource_id
         FROM app.access_log
         ORDER BY occurred_at DESC
         LIMIT 1`
      );
      return r.rows[0];
    });
    expect(lastRow.access_type).toBe('LIST');
    expect(lastRow.resource_id).toBeNull();
  });

  it('개인정보가 아닌 자원 조회는 access_log 를 남기지 않는다', async () => {
    const before = await countRows(env, 'access_log');
    const res = await api('GET', 'items', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    expect(res.status).toBe(200);

    const after = await countRows(env, 'access_log');
    expect(after - before).toBe(0);
  });

  it('조회가 404 로 실패하면 access_log 를 남기지 않는다', async () => {
    const before = await countRows(env, 'access_log');
    const nonExistentId = crypto.randomUUID();
    const res = await api('GET', 'party-contacts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: nonExistentId,
    });
    expect(res.status).toBe(404);

    const after = await countRows(env, 'access_log');
    expect(after - before).toBe(0);
  });

  it('앱 롤은 access_log 에 직접 INSERT 할 수 없다', async () => {
    const appClient = new Client({
      ...adminConfig,
      user: 'cobil_app',
      database: env.testDbName,
    });
    await appClient.connect();
    try {
      let err: any;
      try {
        await appClient.query(
          `INSERT INTO app.access_log (company_id, access_type, resource_type, request_id)
           VALUES ($1, 'READ', 'party_contact', $2)`,
          [env.seed.companyAId, crypto.randomUUID()]
        );
      } catch (e: any) {
        err = e;
      }
      expect(err).toBeDefined();
      expect(err.code).toBe('42501');
    } finally {
      await appClient.end().catch(() => {});
    }
  });
});
