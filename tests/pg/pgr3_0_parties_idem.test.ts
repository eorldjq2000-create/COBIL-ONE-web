import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import {
  GET as getList,
  POST as createResource,
} from '../../src/app/api/v2/r/[resource]/route';

describe('PGR3-0: Parties Resource Idempotency', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('parties_idem');
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('멱등: 같은 Idempotency-Key로 POST 2번 -> 행 1개 생성', async () => {
    const idemKey = `idem-party-${crypto.randomUUID()}`;
    const code = `PT-IDEM-${crypto.randomBytes(3).toString('hex')}`;
    const body = {
      party_code: code,
      legal_name: '멱등 거래처',
    };

    const req1 = makeReq({
      method: 'POST',
      url: '/api/v2/r/parties',
      token: tokenA,
      companyId: env.seed.companyAId,
      body,
      idemKey,
    });
    const res1 = await createResource(req1, {
      params: Promise.resolve({ resource: 'parties' }),
    });
    expect(res1.status).toBe(201);
    const b1 = await res1.json();

    const req2 = makeReq({
      method: 'POST',
      url: '/api/v2/r/parties',
      token: tokenA,
      companyId: env.seed.companyAId,
      body,
      idemKey,
    });
    const res2 = await createResource(req2, {
      params: Promise.resolve({ resource: 'parties' }),
    });
    expect(res2.status).toBe(201);
    const b2 = await res2.json();
    expect(b2.id).toBe(b1.id);

    // DB 확인: 해당 party_code는 1건만 존재
    const listRes = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { party_code: code },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    const listData = await listRes.json();
    expect(listData.rows).toHaveLength(1);
  });
});
