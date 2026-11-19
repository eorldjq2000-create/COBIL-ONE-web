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
import { POST } from '../../src/app/api/v2/members/[memberId]/access/route';
import { GET as resourceGet } from '../../src/app/api/v2/r/[resource]/route';

describe('PGR106-MEMBERACCESS: 직원 접근 정지·재개 (pgr106_member_access)', () => {
  let env: TestEnv;
  let client: Client;
  let ownerToken: string;
  let ownerAal1Token: string;
  let staffToken: string;
  let noPermToken: string;
  let delegationId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr106ac');
    ownerToken = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    ownerAal1Token = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    staffToken = await createTestToken(env.readOnlyUserAuthId, { aal: 'aal2' });
    noPermToken = await createTestToken(env.seed.userNoPermId, { aal: 'aal2' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    delegationId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.approval_delegation (id, company_id, delegator_id, delegate_id, starts_at, ends_at, status)
       VALUES ($1, $2, $3, $4, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '1 day', 'ACTIVE')`,
      [delegationId, env.seed.companyAId, env.readOnlyMemberId, env.seed.memberAId],
    );
  });

  afterAll(async () => {
    await client.end();
    await cleanupTestDb(env.testDbName);
  });

  it('A1: 정지 전에는 직원이 거래처를 읽고, 정지하면 403 이고 위임이 취소된다', async () => {
    const beforeGet = await resourceGet(
      makeReq({ method: 'GET', url: '/api/v2/r/parties',
        token: staffToken,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'parties' }) },
    );
    expect(beforeGet.status).toBe(200);

    const suspendRes = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.readOnlyMemberId}/access`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: '퇴사 예정' },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(suspendRes.status).toBe(200);
    const suspendBody = await suspendRes.json();
    expect(suspendBody.status).toBe('SUSPENDED');
    expect(suspendBody.cancelled_delegations).toBe(1);
    expect(typeof suspendBody.pending_steps).toBe('number');

    const afterGet = await resourceGet(
      makeReq({ method: 'GET', url: '/api/v2/r/parties',
        token: staffToken,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'parties' }) },
    );
    expect(afterGet.status).toBe(403);

    const { rows } = await client.query<{
      cancelled_at: string | null;
      cancelled_by: string | null;
      cancel_reason: string | null;
    }>(
      `SELECT cancelled_at, cancelled_by, cancel_reason FROM app.approval_delegation WHERE id = $1`,
      [delegationId],
    );
    expect(rows[0].cancelled_at).not.toBeNull();
    expect(rows[0].cancelled_by).toBe(env.seed.memberAId);
    expect(rows[0].cancel_reason).toBe('직원 접근 정지: 퇴사 예정');
  });

  it('A2: 이미 정지된 직원을 다시 정지하면 409 INVALID_STATE', async () => {
    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.readOnlyMemberId}/access`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: '중복 정지' },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('INVALID_STATE');
  });

  it('A3: 재개하면 직원이 다시 읽을 수 있다', async () => {
    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.readOnlyMemberId}/access`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'RESUME', reason: '복귀' },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ACTIVE');
    expect(body.cancelled_delegations).toBe(0);

    const afterGet = await resourceGet(
      makeReq({ method: 'GET', url: '/api/v2/r/parties',
        token: staffToken,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'parties' }) },
    );
    expect(afterGet.status).toBe(200);

    const { rows } = await client.query<{ cancelled_at: string | null }>(
      `SELECT cancelled_at FROM app.approval_delegation WHERE id = $1`,
      [delegationId],
    );
    expect(rows[0].cancelled_at).not.toBeNull();
  });

  it('A4: 사유가 비면 400', async () => {
    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.readOnlyMemberId}/access`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: '  ' },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(400);

    const { rows } = await client.query<{ status: string }>(
      `SELECT status FROM app.membership WHERE company_id = $1 AND member_id = $2`,
      [env.seed.companyAId, env.readOnlyMemberId],
    );
    expect(rows[0].status).toBe('ACTIVE');
  });

  it('A5: 자기 자신은 409 SELF_FORBIDDEN', async () => {
    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.seed.memberAId}/access`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: '테스트' },
      }),
      { params: Promise.resolve({ memberId: env.seed.memberAId }) },
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('SELF_FORBIDDEN');
  });

  it('A6: 주인이 아닌 membership 관리자는 403 OWNER_REQUIRED', async () => {
    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, 'manage', 'membership', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId],
    );

    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.readOnlyMemberId}/access`,
        token: noPermToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: '권한 없는 시도' },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('OWNER_REQUIRED');

    const { rows } = await client.query<{ status: string }>(
      `SELECT status FROM app.membership WHERE company_id = $1 AND member_id = $2`,
      [env.seed.companyAId, env.readOnlyMemberId],
    );
    expect(rows[0].status).toBe('ACTIVE');
  });

  it('A7: 다른 대표 계정은 정지할 수 없다', async () => {
    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId],
    );

    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.seed.memberNoPermId}/access`,
        token: ownerToken,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: '대표 정지 시도' },
      }),
      { params: Promise.resolve({ memberId: env.seed.memberNoPermId }) },
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('OWNER_TARGET');
  });

  it('A8: MFA 없는 토큰은 403 MFA_REQUIRED', async () => {
    const res = await POST(
      makeReq({ method: 'POST', url: `/api/v2/members/${env.readOnlyMemberId}/access`,
        token: ownerAal1Token,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: { action: 'SUSPEND', reason: 'MFA 없음' },
      }),
      { params: Promise.resolve({ memberId: env.readOnlyMemberId }) },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('MFA_REQUIRED');
  });
});
