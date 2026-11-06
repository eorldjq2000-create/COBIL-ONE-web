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
import { quoteIdent } from '../../src/server/resources/sql';

describe('PGR3-0: Validation, Strictness & Injection Defense', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('sec_val');
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('유효성: 미등록 자원 404, 허용 안 된 필터 400, limit 0 및 201 400', async () => {
    const resUnreg = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/payroll-run',
        token: tokenA,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'payroll-run' }) }
    );
    expect(resUnreg.status).toBe(404);

    const resBadFilter = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { unknown_col: 'value' },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resBadFilter.status).toBe(400);

    const resLimit0 = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { limit: 0 },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resLimit0.status).toBe(400);

    const resLimit201 = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { limit: 201 },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resLimit201.status).toBe(400);
  });

  it('스키마 엄격성: 생성 본문에 등록 밖 열(company_id, id, status) -> 400', async () => {
    const resComp = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          party_code: 'P-1',
          legal_name: '사',
          company_id: crypto.randomUUID(),
        },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resComp.status).toBe(400);

    const resId = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          party_code: 'P-2',
          legal_name: '사',
          id: crypto.randomUUID(),
        },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resId.status).toBe(400);

    const resStatus = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { party_code: 'P-3', legal_name: '사', status: 'ACTIVE' },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resStatus.status).toBe(400);
  });

  it('주입 방어: 잘못된 자원 이름 404, SQL 인젝션 필터 0건, quoteIdent 예외', async () => {
    const resInj1 = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties;drop',
        token: tokenA,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'parties;drop' }) }
    );
    expect(resInj1.status).toBe(404);

    const resInj2 = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/../x',
        token: tokenA,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: '../x' }) }
    );
    expect(resInj2.status).toBe(404);

    const resSqlInj = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/parties',
        token: tokenA,
        companyId: env.seed.companyAId,
        search: { party_code: "' or 1=1 --" },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(resSqlInj.status).toBe(200);
    const data = await resSqlInj.json();
    expect(data.rows).toHaveLength(0);

    expect(() => quoteIdent('a"b')).toThrow();
  });
});
