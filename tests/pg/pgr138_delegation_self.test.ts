import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';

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
