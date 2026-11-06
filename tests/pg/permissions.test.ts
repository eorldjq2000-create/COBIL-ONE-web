import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('Item 1 & 2: 함수 실행 권한 및 관리 함수 권한 검사', () => {
  const testDbName = `cobil_pgtest_perm_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let appClient: Client;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
    await seeder.end();

    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
    await appClient.connect();
  });

  afterAll(async () => {
    if (appClient) await appClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('컨텍스트 없이 manage_membership 호출 시 거부 및 행 수 불변', async () => {
    const beforeCountRes = await appClient.query('SELECT count(*) FROM app.membership');
    const beforeCount = Number(beforeCountRes.rows[0].count);

    await expect(
      appClient.query(`SELECT app.manage_membership('CREATE', $1, $2)`, [
        seed.memberNoPermId,
        seed.companyAId,
      ])
    ).rejects.toThrow();

    const afterCountRes = await appClient.query('SELECT count(*) FROM app.membership');
    expect(Number(afterCountRes.rows[0].count)).toBe(beforeCount);
  });

  it('일반 멤버(권한 없음) 컨텍스트에서 manage_membership 호출 시 거부 및 행 수 불변', async () => {
    const beforeCountRes = await appClient.query('SELECT count(*) FROM app.membership');
    const beforeCount = Number(beforeCountRes.rows[0].count);

    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2)', [
        seed.userNoPermId,
        seed.companyAId,
      ]);

      await expect(
        appClient.query(`SELECT app.manage_membership('CREATE', $1, $2)`, [
          crypto.randomUUID(),
          seed.companyAId,
        ])
      ).rejects.toThrow();
    } finally {
      await appClient.query('ROLLBACK');
    }

    const afterCountRes = await appClient.query('SELECT count(*) FROM app.membership');
    expect(Number(afterCountRes.rows[0].count)).toBe(beforeCount);
  });

  it('다른 회사 관리자 컨텍스트에서 manage_membership 호출 시 거부 및 행 수 불변', async () => {
    const beforeCountRes = await appClient.query('SELECT count(*) FROM app.membership');
    const beforeCount = Number(beforeCountRes.rows[0].count);

    await appClient.query('BEGIN');
    try {
      // User B is admin in Company B, attempting to modify Company A
      await appClient.query('SELECT app.begin_request($1, $2)', [seed.userBId, seed.companyBId]);

      await expect(
        appClient.query(`SELECT app.manage_membership('CREATE', $1, $2)`, [
          crypto.randomUUID(),
          seed.companyAId,
        ])
      ).rejects.toThrow();
    } finally {
      await appClient.query('ROLLBACK');
    }

    const afterCountRes = await appClient.query('SELECT count(*) FROM app.membership');
    expect(Number(afterCountRes.rows[0].count)).toBe(beforeCount);
  });

  it('동일 회사 관리자 컨텍스트에서 manage_membership 호출 성공', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2)', [seed.userAId, seed.companyAId]);

      const beforeCountRes = await appClient.query('SELECT count(*) FROM app.membership');
      const beforeCount = Number(beforeCountRes.rows[0].count);

      const targetMemberId = crypto.randomUUID();
      const res = await appClient.query(
        `SELECT app.manage_membership('CREATE', $1, $2) as id`,
        [targetMemberId, seed.companyAId]
      );
      expect(res.rows[0].id).toBeDefined();

      const afterCountRes = await appClient.query('SELECT count(*) FROM app.membership');
      expect(Number(afterCountRes.rows[0].count)).toBe(beforeCount + 1);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('트리거 함수 cobil_app 실행 권한 및 PUBLIC 실행 권한 회수 확인', async () => {
    const triggerPriv = await appClient.query(
      "SELECT has_function_privilege('cobil_app', 'app.process_stock_movement_balance()', 'EXECUTE') as has_priv"
    );
    expect(triggerPriv.rows[0].has_priv).toBe(false);

    const publicPriv = await appClient.query(
      "SELECT has_function_privilege('public', 'app.begin_request(uuid, uuid, uuid)', 'EXECUTE') as has_priv"
    );
    expect(publicPriv.rows[0].has_priv).toBe(false);
  });
});
