import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { withRequest } from '../../src/server/db/withRequest';
import { withReadRequest } from '../../src/server/db/withReadRequest';
import { withImpersonation } from '../../src/server/db/withImpersonation';

describe('src/server/db/', () => {
  const testDbName = `cobil_pgtest_db_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const companyId = crypto.randomUUID();
  const user_id = crypto.randomUUID();
  const branchId = crypto.randomUUID();
  let memberId: string;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    await seeder.query(
      `INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, $2, $3)`,
      [companyId, `C_${Date.now()}`, '테스트회사']
    );
    await seeder.query(
      `INSERT INTO app.tax_unit (id, company_id, code, name, business_number) VALUES ($1, $2, $3, $4, $5)`,
      [crypto.randomUUID(), companyId, 'TAX01', '본사사업장', '123-45-67890']
    );
    await seeder.query(
      `INSERT INTO app.branch (id, company_id, code, name) VALUES ($1, $2, $3, $4)`,
      [branchId, companyId, 'BR01', '강남지점']
    );
    memberId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, $4)`,
      [memberId, companyId, user_id, '홍길동']
    );
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), companyId, memberId]
    );
    await seeder.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
       VALUES ($1, $2, $3, '*', '*', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), companyId, memberId, branchId]
    );
    await seeder.end();

    setPool({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
  });

  afterAll(async () => {
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('withRequest: begin_request 컨텍스트 주입 및 정상 커밋', async () => {
    const res = await withRequest(
      { user_id, companyId, branchId },
      async (client) => {
        const check = await client.query('SELECT app.current_company_id() AS cid, app.current_actor_id() AS aid');
        return check.rows[0];
      }
    );
    expect(res.cid).toBe(companyId);
    expect(res.aid).toBe(memberId);
  });

  it('withRequest: 오류 시 롤백 확인', async () => {
    const itemId = crypto.randomUUID();
    await expect(
      withRequest({ user_id, companyId }, async (client) => {
        await client.query(
          `INSERT INTO app.warehouse (id, company_id, code, name) VALUES ($1, $2, $3, $4)`,
          [itemId, companyId, 'WH_FAIL', '실패창고']
        );
        throw new Error('의도된 오류');
      })
    ).rejects.toThrow('의도된 오류');

    const res = await withReadRequest({ user_id, companyId }, async (client) => {
      const q = await client.query('SELECT * FROM app.warehouse WHERE id = $1', [itemId]);
      return q.rows;
    });
    expect(res.length).toBe(0);
  });

  it('withReadRequest: 읽기 요청 컨텍스트 주입', async () => {
    const cid = await withReadRequest({ user_id, companyId }, async (client) => {
      const q = await client.query('SELECT app.current_company_id() AS cid');
      return q.rows[0].cid;
    });
    expect(cid).toBe(companyId);
  });

  it('withImpersonation: 유효하지 않은 세션 거부', async () => {
    const fakeSessionId = crypto.randomUUID();
    await expect(
      withImpersonation(fakeSessionId, async (client) => {
        return client.query('SELECT 1');
      })
    ).rejects.toThrow('유효하지 않거나 만료된 대리접속 세션입니다');
  });
});
