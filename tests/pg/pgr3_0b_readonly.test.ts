import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import {
  GET as getList,
  POST as createResource,
} from '../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('PGR3-0b: readOnly 자원 방어 테스트', () => {
  let env: TestEnv;
  let tokenA: string;
  let testPartyId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr3_0b_ro');
    tokenA = await createTestToken(env.seed.userAId);

    if (!getResource('test-parties-ro')) {
      registerResources([
        {
          name: 'test-parties-ro',
          table: 'party',
          resourceType: 'party',
          module: 'I',
          readOnly: true,
          createSchema: z.object({}).strict(),
          listColumns: ['party_code', 'legal_name'],
          cancellable: true,
          transitions: { ACTIVE: ['SUSPENDED'] },
        },
      ]);
    }

    const client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    testPartyId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party (
        id, company_id, party_code, legal_name, trade_name, normalized_name, status, created_by
      ) VALUES ($1, $2, $3, '테스트거래처', '테스트', '테스트거래처', 'ACTIVE', $4)`,
      [testPartyId, env.seed.companyAId, `RO-${crypto.randomBytes(3).toString('hex')}`, env.seed.memberAId]
    );
    await client.end();
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('readOnly 자원에 POST 요청 시 DB 접속 전 405 READ_ONLY_RESOURCE 반환 및 행 수 불변', async () => {
    const client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    const countBeforeRes = await client.query('SELECT count(*)::int as cnt FROM app.party');
    const countBefore = countBeforeRes.rows[0].cnt;

    const req = makeReq({
      method: 'POST',
      url: '/api/v2/r/test-parties-ro',
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {},
    });
    const res = await createResource(req, {
      params: Promise.resolve({ resource: 'test-parties-ro' }),
    });

    expect(res.status).toBe(405);
    const data = await res.json();
    expect(data.error?.code).toBe('READ_ONLY_RESOURCE');

    const countAfterRes = await client.query('SELECT count(*)::int as cnt FROM app.party');
    const countAfter = countAfterRes.rows[0].cnt;
    await client.end();
    expect(countAfter).toBe(countBefore);
  });

  it('readOnly 자원에 PATCH 요청 시 405 READ_ONLY_RESOURCE 반환', async () => {
    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/r/test-parties-ro/${testPartyId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { row_version: 1, trade_name: '변경시도' },
    });
    const res = await updateResource(req, {
      params: Promise.resolve({ resource: 'test-parties-ro', id: testPartyId }),
    });

    expect(res.status).toBe(405);
    const data = await res.json();
    expect(data.error?.code).toBe('READ_ONLY_RESOURCE');
  });

  it('readOnly 자원에 transition 요청 시 405 READ_ONLY_RESOURCE 반환', async () => {
    const req = makeReq({
      method: 'POST',
      url: `/api/v2/r/test-parties-ro/${testPartyId}/transition`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { from: 'ACTIVE', to: 'SUSPENDED' },
    });
    const res = await transitionResource(req, {
      params: Promise.resolve({ resource: 'test-parties-ro', id: testPartyId }),
    });

    expect(res.status).toBe(405);
    const data = await res.json();
    expect(data.error?.code).toBe('READ_ONLY_RESOURCE');
  });

  it('readOnly 자원에 cancel 요청 시 405 READ_ONLY_RESOURCE 반환', async () => {
    const req = makeReq({
      method: 'POST',
      url: `/api/v2/r/test-parties-ro/${testPartyId}/cancel`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { reason: '취소 시도' },
    });
    const res = await cancelResource(req, {
      params: Promise.resolve({ resource: 'test-parties-ro', id: testPartyId }),
    });

    expect(res.status).toBe(405);
    const data = await res.json();
    expect(data.error?.code).toBe('READ_ONLY_RESOURCE');
  });

  it('readOnly 자원에 GET 목록 및 단건 조회는 정상 200 반환', async () => {
    const listReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/test-parties-ro',
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const listRes = await getList(listReq, {
      params: Promise.resolve({ resource: 'test-parties-ro' }),
    });
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.rows.length).toBeGreaterThanOrEqual(1);

    const detailReq = makeReq({
      method: 'GET',
      url: `/api/v2/r/test-parties-ro/${testPartyId}`,
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const detailRes = await getDetail(detailReq, {
      params: Promise.resolve({ resource: 'test-parties-ro', id: testPartyId }),
    });
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.id).toBe(testPartyId);
  });
});
