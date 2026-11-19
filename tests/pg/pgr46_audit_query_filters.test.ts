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
import { GET as getAuditRoute } from '../../src/app/api/v2/operations/audit/route';
import { queryAuditEvents } from '../../src/server/operations/w4/audit';

describe('PGR46-AWFX: 감사로그 필터 및 WORM 무결성 쿼리 시험', () => {
  let env: TestEnv;
  let client: Client;
  let tokenAal1: string;
  let branch2Id: string;

  beforeAll(async () => {
    env = await initTestDb('pgr46_audit');
    tokenAal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    branch2Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name)
       VALUES ($1, $2, $3, 'BR_2', '지점2')`,
      [branch2Id, env.seed.companyAId, env.seed.taxUnitAId]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('branch_id 로 거른다', async () => {
    const idA = crypto.randomUUID();
    const idB = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.audit_event (
        id, company_id, branch_id, actor_id, action, resource_type,
        resource_id, request_id, occurred_at
      ) VALUES
       ($1, $2, $3, $4, 'CREATE', 'branch_test', $5, 'req-br-1', clock_timestamp()),
       ($6, $2, $7, $4, 'CREATE', 'branch_test', $8, 'req-br-2', clock_timestamp())`,
      [
        idA, env.seed.companyAId, env.seed.branchAId, env.seed.userAId, crypto.randomUUID(),
        idB, branch2Id, crypto.randomUUID(),
      ]
    );

    const rows = await queryAuditEvents(client, env.seed.companyAId, {
      branchId: env.seed.branchAId,
      resourceType: 'branch_test',
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(idA);
    expect(rows[0].branch_id).toBe(env.seed.branchAId);
  });

  it('q 로 action·resource_type·diff_summary 를 부분 검색한다', async () => {
    const id1 = crypto.randomUUID();
    const id2 = crypto.randomUUID();
    const id3 = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.audit_event (
        id, company_id, branch_id, actor_id, action, resource_type,
        resource_id, diff_summary, request_id, occurred_at
      ) VALUES
       ($1, $2, $3, $4, 'POST_ENTRY', 'vouchers', $5, '{"doc_no":"JE-2026-QX0042"}'::jsonb, 'req-q-1', clock_timestamp()),
       ($6, $2, $3, $4, 'UPDATE', 'journal_entries', $7, '{"note":"regular"}'::jsonb, 'req-q-2', clock_timestamp()),
       ($8, $2, $3, $4, 'DELETE', 'inventory', $9, '{"item":"none"}'::jsonb, 'req-q-3', clock_timestamp())`,
      [
        id1, env.seed.companyAId, env.seed.branchAId, env.seed.userAId, crypto.randomUUID(),
        id2, crypto.randomUUID(),
        id3, crypto.randomUUID(),
      ]
    );

    const matchDiff = await queryAuditEvents(client, env.seed.companyAId, { q: 'QX0042' });
    expect(matchDiff).toHaveLength(1);
    expect(matchDiff[0].id).toBe(id1);

    const matchResource = await queryAuditEvents(client, env.seed.companyAId, { q: 'journal' });
    expect(matchResource).toHaveLength(1);
    expect(matchResource[0].resource_type).toBe('journal_entries');
    expect(matchResource[0].id).toBe(id2);
  });

  it('q 의 % _ \\ 는 글자 그대로 찾는다', async () => {
    const idEsc1 = crypto.randomUUID();
    const idEsc2 = crypto.randomUUID();
    const idEsc3 = crypto.randomUUID();
    const idEsc4 = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.audit_event (
        id, company_id, branch_id, actor_id, action, resource_type,
        resource_id, diff_summary, request_id, occurred_at
      ) VALUES
       ($1, $2, $3, $4, 'TEST', 'esctest', $5, '{"k":"A%B"}'::jsonb, 'req-e-1', clock_timestamp()),
       ($6, $2, $3, $4, 'TEST', 'esctest', $7, '{"k":"A_B"}'::jsonb, 'req-e-2', clock_timestamp()),
       ($8, $2, $3, $4, 'TEST', 'esctest', $9, '{"k":"AxxB"}'::jsonb, 'req-e-3', clock_timestamp()),
       ($10, $2, $3, $4, 'TEST', 'esctest', $11, '{"k":"A\\\\B"}'::jsonb, 'req-e-4', clock_timestamp())`,
      [
        idEsc1, env.seed.companyAId, env.seed.branchAId, env.seed.userAId, crypto.randomUUID(),
        idEsc2, crypto.randomUUID(),
        idEsc3, crypto.randomUUID(),
        idEsc4, crypto.randomUUID(),
      ]
    );

    const matchPct = await queryAuditEvents(client, env.seed.companyAId, { q: '%', resourceType: 'esctest' });
    expect(matchPct).toHaveLength(1);
    expect((matchPct[0].diff_summary as any).k).toBe('A%B');

    const matchUnder = await queryAuditEvents(client, env.seed.companyAId, { q: '_', resourceType: 'esctest' });
    expect(matchUnder).toHaveLength(1);
    expect((matchUnder[0].diff_summary as any).k).toBe('A_B');

    const matchSlash = await queryAuditEvents(client, env.seed.companyAId, { q: '\\', resourceType: 'esctest' });
    expect(matchSlash).toHaveLength(1);
    expect((matchSlash[0].diff_summary as any).k).toBe('A\\B');

    const matchExact = await queryAuditEvents(client, env.seed.companyAId, { q: 'A%B', resourceType: 'esctest' });
    expect(matchExact).toHaveLength(1);
    expect((matchExact[0].diff_summary as any).k).toBe('A%B');
  });

  it('해시는 hex 로 돌려준다', async () => {
    const idHash = crypto.randomUUID();
    const idNoHash = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.audit_event (
        id, company_id, branch_id, actor_id, action, resource_type,
        resource_id, after_hash, request_id, occurred_at
      ) VALUES
       ($1, $2, $3, $4, 'HASH_TEST', 'hash_mod', $5, decode('abcd', 'hex'), 'req-h-1', clock_timestamp()),
       ($6, $2, $3, $4, 'NO_HASH_TEST', 'hash_mod', $7, NULL, 'req-h-2', clock_timestamp())`,
      [
        idHash, env.seed.companyAId, env.seed.branchAId, env.seed.userAId, crypto.randomUUID(),
        idNoHash, crypto.randomUUID(),
      ]
    );

    const rows = await queryAuditEvents(client, env.seed.companyAId, {
      resourceType: 'hash_mod',
    });

    const rowWithHash = rows.find((r) => r.id === idHash);
    const rowNoHash = rows.find((r) => r.id === idNoHash);

    expect(rowWithHash).toBeDefined();
    expect(rowWithHash.after_hash_hex).toBe('abcd');
    expect('ip_hash' in rowWithHash).toBe(false);
    expect('before_hash' in rowWithHash).toBe(false);
    expect('after_hash' in rowWithHash).toBe(false);

    expect(rowNoHash).toBeDefined();
    expect(rowNoHash.after_hash_hex).toBeNull();
  });

  it('경로는 uuid 가 아닌 actor_id 를 400 으로 거절한다', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/operations/audit?actor_id=홍길동',
      token: tokenAal1,
      companyId: env.seed.companyAId,
    });

    const res = await getAuditRoute(req);
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(body.error).toBeDefined();
    expect(body.events).toBeUndefined();
  });
});
