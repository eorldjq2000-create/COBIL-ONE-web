import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';

// PGR124: 범용 목록·단건 응답의 row_version 은 문자열('1')이다. 화면이 받은 값을 그대로 PATCH 에 실으면
// 숫자만 받던 스키마가 400 을 냈다. 양의 정수와 양의 정수 문자열을 모두 받고, 그 밖의 값은 400 이다.
describe('PGR124 범용 PATCH 의 row_version 문자열', () => {
  let env: TestEnv;
  let token: string;
  let partyId: string;
  const patch = (body: Record<string, unknown>) =>
    updateResource(
      makeReq({ method: 'PATCH', url: `/api/v2/r/parties/${partyId}`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ resource: 'parties', id: partyId }) }
    );

  beforeAll(async () => {
    env = await initTestDb('pgr124_rv');
    token = await createTestToken(env.seed.userAId);
    const res = await createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/parties', token, companyId: env.seed.companyAId,
        body: {
          party_code: `PT-${crypto.randomBytes(3).toString('hex')}`,
          legal_name: '(주)버전시험',
          trade_name: '버전',
          tax_number: '1234567890',
        },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(res.status).toBe(201);
    partyId = (await res.json()).id;
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('목록이 준 문자열 row_version 으로 수정하면 200 이고 버전이 오른다', async () => {
    const res = await patch({ row_version: '1', trade_name: '문자열버전' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.row_version).toBe('2');
    expect(body.trade_name).toBe('문자열버전');
  });

  it('옛 문자열 row_version 은 409 VERSION_CONFLICT 다', async () => {
    const res = await patch({ row_version: '1', trade_name: '옛버전' });
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('VERSION_CONFLICT');
  });

  it('숫자 row_version 도 그대로 받는다', async () => {
    const res = await patch({ row_version: 2, trade_name: '숫자버전' });
    expect(res.status).toBe(200);
    expect((await res.json()).row_version).toBe('3');
  });

  it.each(['0', '-1', 'abc', '1.5', '', ' 3', '03'])('잘못된 문자열 row_version %j 은 400 이다', async (rv) => {
    const res = await patch({ row_version: rv, trade_name: '거부' });
    expect(res.status).toBe(400);
  });

  it('거부된 요청은 쓰지 않았다 — 버전 3 으로 다음 수정이 된다', async () => {
    const res = await patch({ row_version: '3', trade_name: '마지막' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.row_version).toBe('4');
    expect(body.trade_name).toBe('마지막');
  });
});
