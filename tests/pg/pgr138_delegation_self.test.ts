import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as patchResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';

// PGR138: 대결 위임의 위임자는 요청자 본인(회원 id)이다. 서버 판정(delegation.ts)이 회원 id 로 비교하므로
// 클라이언트가 로그인 사용자 id 나 남의 회원 id 를 보내도 서버가 요청자 회원 id 로 덮어쓴다.
describe('PGR138 대결 위임 위임자는 서버가 정한다', () => {
  let env: TestEnv;
  let token: string;
  let db: Client;
  const create = (delegator_id: string, delegate_id: string) =>
    createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/approval-delegations', token, companyId: env.seed.companyAId,
        body: {
          delegator_id, delegate_id,
          starts_at: '2026-11-20T00:00:00.000Z', ends_at: '2026-11-27T23:59:59.999Z',
          resource_filter: { reason: '출장' },
        },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations' }) }
    );
  const stored = async (id: string) =>
    (await db.query('SELECT delegator_id, delegate_id FROM app.approval_delegation WHERE id = $1', [id])).rows[0];

  beforeAll(async () => {
    env = await initTestDb('pgr138_dlg');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
  }, 120_000);
  afterAll(async () => {
    await db?.end().catch(() => {});
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 로그인 사용자 id 를 위임자로 보내도 요청자 회원 id 로 저장된다', async () => {
    const res = await create(env.seed.userAId, env.seed.memberNoPermId);
    expect(res.status).toBe(201);
    const row = await stored((await res.json()).id);
    expect(row.delegator_id).toBe(env.seed.memberAId);
  });

  it('2. 남의 회원 id 를 위임자로 보내도 요청자 회원 id 로 저장된다(위조 차단)', async () => {
    const res = await create(env.seed.memberNoPermId, env.seed.memberAId);
    expect(res.status).toBe(201);
    const row = await stored((await res.json()).id);
    expect(row.delegator_id).toBe(env.seed.memberAId);
  });

  it('3. 대리인(delegate_id)은 보낸 값 그대로 저장된다', async () => {
    const res = await create(env.seed.memberAId, env.seed.memberNoPermId);
    expect(res.status).toBe(201);
    const row = await stored((await res.json()).id);
    expect(row.delegate_id).toBe(env.seed.memberNoPermId);
  });
});

// PGR142: 위임 수정·취소는 위임자 본인만. 같은 권한을 가진 다른 직원은 403 NOT_OWNER.
describe('PGR142 대결 위임 수정·취소는 위임자 본인만', () => {
  let env: TestEnv;
  let ownerToken: string;
  let otherToken: string;
  let otherMemberId: string;
  let db: Client;
  const base = (token: string) => ({ token, companyId: env.seed.companyAId });
  const create = (token: string) =>
    createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/approval-delegations', ...base(token),
        body: {
          delegator_id: env.seed.memberAId, delegate_id: env.seed.memberNoPermId,
          starts_at: '2026-11-20T00:00:00.000Z', ends_at: '2026-11-27T23:59:59.999Z',
          resource_filter: { reason: '출장' },
        },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations' }) }
    );
  const row = async (id: string) =>
    (await db.query('SELECT delegator_id, ends_at, row_version, cancelled_at FROM app.approval_delegation WHERE id = $1', [id])).rows[0];
  const patch = (token: string, id: string, row_version: number) =>
    patchResource(
      makeReq({
        method: 'PATCH', url: `/api/v2/r/approval-delegations/${id}`, ...base(token),
        body: { ends_at: '2026-12-31T23:59:59.999Z', row_version },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations', id }) }
    );
  const cancel = (token: string, id: string) =>
    cancelResource(
      makeReq({
        method: 'POST', url: `/api/v2/r/approval-delegations/${id}/cancel`, ...base(token),
        body: { reason: '시험 취소' },
      }),
      { params: Promise.resolve({ resource: 'approval-delegations', id }) }
    );

  beforeAll(async () => {
    env = await initTestDb('pgr142_dlg');
    ownerToken = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
    // 같은 회사, 위임 create·update·cancel 권한을 가진 다른 직원
    const otherAuthId = crypto.randomUUID();
    otherMemberId = crypto.randomUUID();
    await db.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '다른직원', 'ACTIVE')`,
      [otherMemberId, env.seed.companyAId, otherAuthId]
    );
    await db.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [crypto.randomUUID(), env.seed.companyAId, otherMemberId]
    );
    for (const act of ['create', 'read', 'update', 'cancel']) {
      await db.query(
        `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
         VALUES ($1, $2, $3, $4, 'approval_delegation', 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, otherMemberId, act]
      );
    }
    otherToken = await createTestToken(otherAuthId);
  }, 120_000);
  afterAll(async () => {
    await db?.end().catch(() => {});
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 다른 직원도 권한이 있어 자기 위임은 만들 수 있다(권한 준비 확인)', async () => {
    const res = await create(otherToken);
    expect(res.status).toBe(201);
    expect((await row((await res.json()).id)).delegator_id).toBe(otherMemberId);
  });

  it('2. 다른 직원이 남의 위임 기간을 바꾸면 403 NOT_OWNER 이고 행은 그대로다', async () => {
    const id = (await (await create(ownerToken)).json()).id;
    const before = await row(id);
    const res = await patch(otherToken, id, Number(before.row_version));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('NOT_OWNER');
    const after = await row(id);
    expect(String(after.ends_at)).toBe(String(before.ends_at));
    expect(Number(after.row_version)).toBe(Number(before.row_version));
  });

  it('3. 다른 직원이 남의 위임을 취소하면 403 NOT_OWNER 이고 취소되지 않는다', async () => {
    const id = (await (await create(ownerToken)).json()).id;
    const res = await cancel(otherToken, id);
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('NOT_OWNER');
    expect((await row(id)).cancelled_at).toBeNull();
  });

  it('4. 위임자 본인은 기간을 바꾸고 취소할 수 있다', async () => {
    const id = (await (await create(ownerToken)).json()).id;
    const before = await row(id);
    const patched = await patch(ownerToken, id, Number(before.row_version));
    expect(patched.status).toBe(200);
    const cancelled = await cancel(ownerToken, id);
    expect(cancelled.status).toBe(200);
    expect((await row(id)).cancelled_at).not.toBeNull();
  });
});
