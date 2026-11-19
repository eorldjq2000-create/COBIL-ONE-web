import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';
import { GET, PUT } from '../../src/app/api/v2/members/[memberId]/permissions/route';

describe('PGR105-MEMBERPERM: 직원 권한 저장·조회 서버 (pgr105_member_permissions)', () => {
  let env: TestEnv;
  let client: Client;
  let ownerToken: string;
  let ownerAal1Token: string;
  let noPermToken: string;

  beforeAll(async () => {
    env = await initTestDb('pgr105mp');
    ownerToken = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    ownerAal1Token = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    noPermToken = await createTestToken(env.seed.userNoPermId, { aal: 'aal2' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await cleanupTestDb(env.testDbName);
  });

  async function countActiveCompanyGrants(memberId: string): Promise<number> {
    const { rows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM app.permission_grant
       WHERE company_id = $1 AND member_id = $2
         AND scope_type = 'COMPANY' AND cancelled_at IS NULL`,
      [env.seed.companyAId, memberId],
    );
    return Number(rows[0]?.n ?? 0);
  }

  it('M1: 주인이 영업·거래처 조회를 켜면 grant 가 생기고 계획에 있는 기존 party read 는 유지된다', async () => {
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canViewSales: true, canViewClients: true },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.permissions.canViewSales).toBe(true);
    expect(body.granted).toBeGreaterThan(0);

    const { rows: salesQuoteRows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM app.permission_grant
       WHERE member_id = $1 AND action = 'read' AND resource_type = 'sales_quotation' AND cancelled_at IS NULL`,
      [env.readOnlyMemberId],
    );
    expect(Number(salesQuoteRows[0].n)).toBe(1);

    const { rows: partyRows } = await client.query<{ cancelled_at: string | null }>(
      `SELECT cancelled_at FROM app.permission_grant
       WHERE member_id = $1 AND action = 'read' AND resource_type = 'party' AND cancelled_at IS NULL`,
      [env.readOnlyMemberId],
    );
    expect(partyRows.length).toBeGreaterThanOrEqual(1);
    expect(partyRows[0].cancelled_at).toBeNull();
  });

  it('M2: 같은 요청을 다시 보내면 부여·회수가 0건이다', async () => {
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canViewSales: true, canViewClients: true },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.granted).toBe(0);
    expect(body.revoked).toBe(0);
  });

  it('M3: 키를 끄면 그 권한이 회수된다', async () => {
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: {},
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.revoked).toBeGreaterThan(0);
    expect(await countActiveCompanyGrants(env.readOnlyMemberId)).toBe(0);

    const { rows } = await client.query<{ cancelled_by: string | null; cancel_reason: string | null }>(
      `SELECT cancelled_by, cancel_reason FROM app.permission_grant
       WHERE company_id = $1 AND member_id = $2 AND cancelled_at IS NOT NULL
       LIMIT 1`,
      [env.seed.companyAId, env.readOnlyMemberId],
    );
    expect(rows.length).toBe(1);
    expect(rows[0].cancelled_by).toBe(env.seed.memberAId);
    expect(rows[0].cancel_reason).toBe('권한 회수');
  });

  it('M4: 주인이 아닌 회원은 membership manage 가 있어도 403 OWNER_REQUIRED', async () => {
    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, 'manage', 'membership', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId],
    );
    const before = await countActiveCompanyGrants(env.readOnlyMemberId);

    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: noPermToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canViewSales: true },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('OWNER_REQUIRED');
    expect(await countActiveCompanyGrants(env.readOnlyMemberId)).toBe(before);
  });

  it('M5: 자기 자신은 409 SELF_FORBIDDEN', async () => {
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.seed.memberAId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canViewSales: true },
      }),
      { params: Promise.resolve({ memberId: env.seed.memberAId }) },
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('SELF_FORBIDDEN');
  });

  it('M6: 권한 관리 키를 켜면 400 OWNER_ONLY_PERMISSION', async () => {
    const before = await countActiveCompanyGrants(env.readOnlyMemberId);
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canManagePermissions: true },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('OWNER_ONLY_PERMISSION');
    expect(await countActiveCompanyGrants(env.readOnlyMemberId)).toBe(before);
  });

  it('M7: 정의에 없는 키는 400', async () => {
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canFly: true },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(400);
  });

  it('M8: 다른 회사 직원은 404', async () => {
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.seed.memberBId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canViewSales: true },
      }),
      { params: Promise.resolve({ memberId: env.seed.memberBId }) },
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('MEMBER_NOT_FOUND');
  });

  it('M9b: 대표 계정은 자기 권한도 GET 으로 볼 수 있다', async () => {
    const res = await GET(
      makeReq({ method: 'GET', url: `/api/v2/members/${env.seed.memberAId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ memberId: env.seed.memberAId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.permissions.canManagePermissions).toBe(true);
  });

  it('M9: GET 은 현재 grant 와 요약을 돌려준다', async () => {
    const putRes = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { canViewSales: true },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(putRes.status).toBe(200);

    const getRes = await GET(
      makeReq({ method: 'GET', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerToken,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.grants.length).toBeGreaterThan(0);
    expect(body.permissions.canViewSales).toBe(true);
    expect(body.membership_status).toBe('ACTIVE');
  });

  it('M10: MFA 없는 토큰은 거부된다', async () => {
    const before = await countActiveCompanyGrants(env.readOnlyMemberId);
    const res = await PUT(
      makeReq({ method: 'PUT', url: `/api/v2/members/${env.readOnlyMemberId}/permissions`,
        token: ownerAal1Token,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: {},
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('MFA_REQUIRED');
    expect(await countActiveCompanyGrants(env.readOnlyMemberId)).toBe(before);
  });
});
