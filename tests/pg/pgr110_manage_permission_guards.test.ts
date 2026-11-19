import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, TestEnv, adminConfig } from './fixtures/pgr3_0_fixture';

describe('pgr110 manage_permission guards', () => {
  let env: TestEnv;
  let appClient: Client;
  let adminClient: Client;

  beforeAll(async () => {
    env = await initTestDb('pgr110pg');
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

  async function withActorTx(authUserId: string, companyId: string, fn: () => Promise<void>) {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [authUserId, companyId]);
      await fn();
    } finally {
      await appClient.query('ROLLBACK').catch(() => {});
    }
  }

  it('G1 manage 만 가진 회원은 권한을 줄 수 없다', async () => {
    await adminClient.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES (app.uuidv7(), $1, $2, 'manage', 'permission', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [env.seed.companyAId, env.readOnlyMemberId]
    );

    await withActorTx(env.readOnlyUserAuthId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('GRANT', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, NULL)",
          [env.seed.companyAId, env.seed.memberAId]
        )
      ).rejects.toThrow(/권한 관리 권한이 없습니다/);
    });

    const cnt = await adminClient.query(
      "SELECT count(*)::int AS c FROM app.permission_grant WHERE member_id = $1 AND action = 'read' AND resource_type = 'sales_order'",
      [env.seed.memberAId]
    );
    expect(cnt.rows[0].c).toBe(0);
  });

  it('G2 manage 만 가진 회원은 권한을 회수할 수 없다', async () => {
    const seedGrant = await adminClient.query(
      "SELECT id FROM app.permission_grant WHERE member_id = $1 AND action = 'read' AND resource_type = 'party' AND cancelled_at IS NULL LIMIT 1",
      [env.seed.memberAId]
    );
    const targetId = seedGrant.rows[0]?.id;
    if (targetId) {
      await withActorTx(env.readOnlyUserAuthId, env.seed.companyAId, async () => {
        await expect(
          appClient.query(
            "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'party', 'COMPANY', NULL, $3)",
            [env.seed.companyAId, env.seed.memberAId, targetId]
          )
        ).rejects.toThrow(/권한 관리 권한이 없습니다/);
      });
      const check = await adminClient.query('SELECT cancelled_at FROM app.permission_grant WHERE id = $1', [targetId]);
      expect(check.rows[0].cancelled_at).toBeNull();
    } else {
      await withActorTx(env.readOnlyUserAuthId, env.seed.companyAId, async () => {
        await expect(
          appClient.query(
            "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'party', 'COMPANY', NULL, app.uuidv7())",
            [env.seed.companyAId, env.seed.memberAId]
          )
        ).rejects.toThrow(/권한 관리 권한이 없습니다/);
      });
    }
  });

  it('G3 대표 권한(* 행위·* 자원·admin 행위)은 줄 수 없다', async () => {
    for (const [act, res] of [['*', '*'], ['admin', 'permission'], ['read', '*']]) {
      await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
        await expect(
          appClient.query(
            "SELECT app.manage_permission('GRANT', $1, $2, $3, $4, 'COMPANY', NULL, NULL)",
            [env.seed.companyAId, env.readOnlyMemberId, act, res]
          )
        ).rejects.toThrow(/대표 권한은 이 함수로 줄 수 없습니다/);
      });
    }
    const cnt = await adminClient.query(
      "SELECT count(*)::int AS c FROM app.permission_grant WHERE member_id = $1 AND (action IN ('*', 'admin') OR resource_type = '*')",
      [env.readOnlyMemberId]
    );
    expect(cnt.rows[0].c).toBe(0);
  });

  it('G4 자기 자신에게는 주거나 회수할 수 없다', async () => {
    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('GRANT', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, NULL)",
          [env.seed.companyAId, env.seed.memberAId]
        )
      ).rejects.toThrow(/자기 자신의 권한은 바꿀 수 없습니다/);
    });

    const seedGrant = await adminClient.query(
      "SELECT id FROM app.permission_grant WHERE member_id = $1 AND cancelled_at IS NULL LIMIT 1",
      [env.seed.memberAId]
    );
    const gid = seedGrant.rows[0].id;
    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'party', 'COMPANY', NULL, $3)",
          [env.seed.companyAId, env.seed.memberAId, gid]
        )
      ).rejects.toThrow(/자기 자신의 권한은 바꿀 수 없습니다/);
    });
    const check = await adminClient.query('SELECT cancelled_at FROM app.permission_grant WHERE id = $1', [gid]);
    expect(check.rows[0].cancelled_at).toBeNull();
  });

  it('G5 대표 권한 행은 회수할 수 없다', async () => {
    const ins = await adminClient.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES (app.uuidv7(), $1, $2, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour') RETURNING id`,
      [env.seed.companyAId, env.readOnlyMemberId]
    );
    const ownerGrantId = ins.rows[0].id;
    try {
      await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
        await expect(
          appClient.query(
            "SELECT app.manage_permission('REVOKE', $1, $2, '*', '*', 'COMPANY', NULL, $3)",
            [env.seed.companyAId, env.readOnlyMemberId, ownerGrantId]
          )
        ).rejects.toThrow(/회사 대표 권한은 회수할 수 없습니다/);
      });
      const check = await adminClient.query('SELECT cancelled_at FROM app.permission_grant WHERE id = $1', [ownerGrantId]);
      expect(check.rows[0].cancelled_at).toBeNull();
    } finally {
      await adminClient.query('DELETE FROM app.permission_grant WHERE id = $1', [ownerGrantId]);
    }
  });

  it('G6 행위 이름은 소문자만', async () => {
    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('GRANT', $1, $2, 'READ', 'sales_order', 'COMPANY', NULL, NULL)",
          [env.seed.companyAId, env.readOnlyMemberId]
        )
      ).rejects.toThrow(/행위 이름은 소문자여야 합니다/);
    });

    await expect(
      adminClient.query(
        `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
         VALUES (app.uuidv7(), $1, $2, 'Read', 'sales_order', 'COMPANY', clock_timestamp())`,
        [env.seed.companyAId, env.readOnlyMemberId]
      )
    ).rejects.toThrow(/permission_grant_action_lower/);
  });

  it('G7 다른 회사의 grant id 는 회수할 수 없다', async () => {
    const bGrant = await adminClient.query(
      'SELECT id, action, resource_type FROM app.permission_grant WHERE member_id = $1 AND cancelled_at IS NULL LIMIT 1',
      [env.seed.memberBId]
    );
    const { id, action, resource_type } = bGrant.rows[0];
    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_permission('REVOKE', $1, $2, $3, $4, 'COMPANY', NULL, $5)",
          [env.seed.companyAId, env.seed.memberBId, action, resource_type, id]
        )
      ).rejects.toThrow(/회수할 권한이 없습니다/);
    });
    const check = await adminClient.query('SELECT cancelled_at FROM app.permission_grant WHERE id = $1', [id]);
    expect(check.rows[0].cancelled_at).toBeNull();
  });

  it('G8 회수할 때 행위·자원 이름이 행과 다르면 거부', async () => {
    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      const g = await appClient.query(
        "SELECT app.manage_permission('GRANT', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, NULL) AS id",
        [env.seed.companyAId, env.readOnlyMemberId]
      );
      await expect(
        appClient.query(
          "SELECT app.manage_permission('REVOKE', $1, $2, 'update', 'sales_order', 'COMPANY', NULL, $3)",
          [env.seed.companyAId, env.readOnlyMemberId, g.rows[0].id]
        )
      ).rejects.toThrow(/회수할 권한이 없습니다/);
    });
  });

  it('G9 대표는 남에게 소문자 권한을 주고 회수할 수 있다(회귀)', async () => {
    let grantId: string;
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [env.seed.userAId, env.seed.companyAId]);
      const g = await appClient.query(
        "SELECT app.manage_permission('GRANT', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, NULL) AS id",
        [env.seed.companyAId, env.readOnlyMemberId]
      );
      grantId = g.rows[0].id;
      await appClient.query(
        "SELECT app.manage_permission('REVOKE', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, $3)",
        [env.seed.companyAId, env.readOnlyMemberId, grantId]
      );
      await appClient.query('COMMIT');
    } catch (err) {
      await appClient.query('ROLLBACK').catch(() => {});
      throw err;
    }
    const check = await adminClient.query('SELECT cancelled_at, cancelled_by FROM app.permission_grant WHERE id = $1', [grantId]);
    expect(check.rows[0].cancelled_at).not.toBeNull();
    expect(check.rows[0].cancelled_by).toBe(env.seed.memberAId);
  });
});
