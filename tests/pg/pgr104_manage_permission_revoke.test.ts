import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, TestEnv, adminConfig } from './fixtures/pgr3_0_fixture';

describe('pgr104 manage_permission REVOKE', () => {
  let env: TestEnv;
  let appClient: Client;
  let adminClient: Client;
  let r1GrantId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr104rv');
    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: env.testDbName,
    });
    await appClient.connect();

    adminClient = new Client({
      ...adminConfig,
      database: env.testDbName,
    });
    await adminClient.connect();
  });

  afterAll(async () => {
    if (appClient) await appClient.end().catch(() => {});
    if (adminClient) await adminClient.end().catch(() => {});
    if (env?.testDbName) await cleanupTestDb(env.testDbName);
  });

  it('R1 회사 주인이 준 권한을 회수하면 취소자·사유·종료시각이 채워진다', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [env.seed.userAId, env.seed.companyAId]);
      const resGrant = await appClient.query(
        "SELECT app.manage_permission('GRANT', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, NULL) AS id",
        [env.seed.companyAId, env.readOnlyMemberId]
      );
      r1GrantId = resGrant.rows[0].id;
      await appClient.query(
        "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, $3)",
        [env.seed.companyAId, env.readOnlyMemberId, r1GrantId]
      );
      await appClient.query('COMMIT');
    } catch (err) {
      await appClient.query('ROLLBACK').catch(() => {});
      throw err;
    }

    const res = await adminClient.query(
      'SELECT cancelled_at, valid_to, cancelled_by, cancel_reason FROM app.permission_grant WHERE id = $1',
      [r1GrantId]
    );
    expect(res.rows[0].cancelled_at).not.toBeNull();
    expect(res.rows[0].valid_to).not.toBeNull();
    expect(res.rows[0].cancelled_by).toBe(env.seed.memberAId);
    expect(res.rows[0].cancel_reason).toBe('권한 회수');
  });

  it('R2 다른 회원의 grant id 로 회수하면 예외가 나고 그 행은 그대로다', async () => {
    const seedGrantRes = await adminClient.query(
      "SELECT id FROM app.permission_grant WHERE company_id = $1 AND member_id = $2 AND action = '*' LIMIT 1",
      [env.seed.companyAId, env.seed.memberAId]
    );
    const seedGrantId = seedGrantRes.rows[0].id;

    await appClient.query('BEGIN');
    await appClient.query('SELECT app.begin_request($1, $2, NULL)', [env.seed.userAId, env.seed.companyAId]);
    try {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, $3)",
          [env.seed.companyAId, env.readOnlyMemberId, seedGrantId]
        )
      ).rejects.toThrow(/회수할 권한이 없습니다/);
    } finally {
      await appClient.query('ROLLBACK');
    }

    const checkRes = await adminClient.query(
      'SELECT cancelled_at FROM app.permission_grant WHERE id = $1',
      [seedGrantId]
    );
    expect(checkRes.rows[0].cancelled_at).toBeNull();
  });

  it('R3 이미 회수된 권한을 다시 회수하면 예외가 난다', async () => {
    await appClient.query('BEGIN');
    await appClient.query('SELECT app.begin_request($1, $2, NULL)', [env.seed.userAId, env.seed.companyAId]);
    try {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, $3)",
          [env.seed.companyAId, env.readOnlyMemberId, r1GrantId]
        )
      ).rejects.toThrow(/회수할 권한이 없습니다/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('R4 다른 회사 문맥에서는 회수할 수 없다', async () => {
    await appClient.query('BEGIN');
    await appClient.query('SELECT app.begin_request($1, $2, NULL)', [env.seed.userAId, env.seed.companyAId]);
    try {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, $3)",
          [env.seed.companyBId, env.readOnlyMemberId, r1GrantId]
        )
      ).rejects.toThrow(/요청 컨텍스트가 없거나 회사가 일치하지 않습니다/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('R5 권한 관리 권한이 없는 회원은 부여할 수 없다', async () => {
    await appClient.query('BEGIN');
    await appClient.query('SELECT app.begin_request($1, $2, NULL)', [env.readOnlyUserAuthId, env.seed.companyAId]);
    try {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('GRANT', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, NULL)",
          [env.seed.companyAId, env.readOnlyMemberId]
        )
      ).rejects.toThrow(/권한 관리 권한이 없습니다/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });
});
