import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, TestEnv, adminConfig } from './fixtures/pgr3_0_fixture';

describe('pgr113 manage_membership guards', () => {
  let env: TestEnv;
  let appClient: Client;
  let adminClient: Client;

  beforeAll(async () => {
    env = await initTestDb('pgr113pg');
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

  async function getMembershipId(companyId: string, memberId: string): Promise<string> {
    const res = await adminClient.query<{ id: string }>(
      'SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1',
      [companyId, memberId]
    );
    return res.rows[0].id;
  }

  async function getMembershipStatus(membershipId: string): Promise<string> {
    const res = await adminClient.query<{ status: string }>(
      'SELECT status FROM app.membership WHERE id = $1',
      [membershipId]
    );
    return res.rows[0].status;
  }

  it('M1 회원 번호와 멤버십 번호가 어긋나면 거부하고 그 멤버십은 그대로다', async () => {
    const noPermMembershipId = await getMembershipId(env.seed.companyAId, env.seed.memberNoPermId);

    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, $3)",
          [env.readOnlyMemberId, env.seed.companyAId, noPermMembershipId]
        )
      ).rejects.toThrow(/멤버십을 찾을 수 없습니다/);
    });

    expect(await getMembershipStatus(noPermMembershipId)).toBe('ACTIVE');
  });

  it('M2 회사 대표의 멤버십은 멤버십 관리자도 바꿀 수 없다', async () => {
    const ownerMembershipId = await getMembershipId(env.seed.companyAId, env.seed.memberAId);

    await adminClient.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES (app.uuidv7(), $1, $2, 'manage', 'membership', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [env.seed.companyAId, env.readOnlyMemberId]
    );

    try {
      await withActorTx(env.readOnlyUserAuthId, env.seed.companyAId, async () => {
        await expect(
          appClient.query(
            "SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, $3)",
            [env.seed.memberAId, env.seed.companyAId, ownerMembershipId]
          )
        ).rejects.toThrow(/회사 대표의 멤버십은 바꿀 수 없습니다/);
      });

      expect(await getMembershipStatus(ownerMembershipId)).toBe('ACTIVE');
    } finally {
      await adminClient.query(
        "DELETE FROM app.permission_grant WHERE company_id = $1 AND member_id = $2 AND action = 'manage' AND resource_type = 'membership'",
        [env.seed.companyAId, env.readOnlyMemberId]
      );
    }
  });

  it('M3 자기 자신의 멤버십은 바꿀 수 없다', async () => {
    const selfMembershipId = await getMembershipId(env.seed.companyAId, env.seed.memberAId);

    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, $3)",
          [env.seed.memberAId, env.seed.companyAId, selfMembershipId]
        )
      ).rejects.toThrow(/자기 자신의 멤버십은 바꿀 수 없습니다/);
    });

    expect(await getMembershipStatus(selfMembershipId)).toBe('ACTIVE');
  });

  it('M4 멤버십 번호 없이 UPDATE 하면 거부한다', async () => {
    const targetMembershipId = await getMembershipId(env.seed.companyAId, env.readOnlyMemberId);

    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, NULL)",
          [env.readOnlyMemberId, env.seed.companyAId]
        )
      ).rejects.toThrow(/멤버십 번호가 필요합니다/);
    });

    expect(await getMembershipStatus(targetMembershipId)).toBe('ACTIVE');
  });

  it('M5 다른 회사 멤버십 번호는 거부한다', async () => {
    const otherMembershipId = await getMembershipId(env.seed.companyBId, env.seed.memberBId);

    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      await expect(
        appClient.query(
          "SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, $3)",
          [env.seed.memberBId, env.seed.companyAId, otherMembershipId]
        )
      ).rejects.toThrow(/멤버십을 찾을 수 없습니다/);
    });

    expect(await getMembershipStatus(otherMembershipId)).toBe('ACTIVE');
  });

  it('M6 대표가 직원의 맞는 멤버십을 정지하면 성공하고 그 번호를 돌려준다', async () => {
    const targetMembershipId = await getMembershipId(env.seed.companyAId, env.readOnlyMemberId);

    await withActorTx(env.seed.userAId, env.seed.companyAId, async () => {
      const res = await appClient.query<{ manage_membership: string }>(
        "SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, $3)",
        [env.readOnlyMemberId, env.seed.companyAId, targetMembershipId]
      );
      expect(res.rows[0].manage_membership).toBe(targetMembershipId);

      const statusRes = await appClient.query<{ status: string }>(
        'SELECT status FROM app.membership WHERE id = $1',
        [targetMembershipId]
      );
      expect(statusRes.rows[0].status).toBe('SUSPENDED');
    });
  });
});
