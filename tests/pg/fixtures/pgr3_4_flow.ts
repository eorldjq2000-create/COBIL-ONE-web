import { expect } from 'vitest';
import { makeReq, createTestToken } from './pgr3_0_fixture';
import { countRows, readRow, PlanEnv } from './pgr3_4_seed';
import { GET as getList, POST as createResource } from '../../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail, PATCH as updateResource } from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as cancelResource } from '../../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';

export interface Tokens {
  tokenA: string;
  tokenB: string;
  tokenRead: string;
}

export async function makeTokens(env: PlanEnv): Promise<Tokens> {
  return {
    tokenA: await createTestToken(env.seed.userAId),
    tokenB: await createTestToken(env.seed.userBId),
    tokenRead: await createTestToken(env.readOnlyUserAuthId),
  };
}

export interface FlowSpec {
  resource: string;
  table: string;
  createBody: Record<string, unknown>;
  patchBody: Record<string, unknown>;
  checkPatched: (row: Record<string, any>) => void;
  initialStatus: string;
  docPrefix?: string;
  transition: { from: string; to: string; badFrom: string; badTo: string };
  readOnlyResource: { resource: string; table: string };
}

const params = (resource: string, id?: string) => ({
  params: Promise.resolve(id ? { resource, id } : { resource }),
});

const FORBIDDEN_KEYS: Record<string, unknown> = {
  company_id: '00000000-0000-4000-8000-000000000001',
  branch_id: '00000000-0000-4000-8000-000000000002',
  created_by: '00000000-0000-4000-8000-000000000003',
  status: 'COMPLETED',
  document_no: 'X-0001',
};

function post(env: PlanEnv, token: string, resource: string, body: unknown) {
  return createResource(
    makeReq({ method: 'POST', url: `/api/v2/r/${resource}`, token, companyId: env.seed.companyAId, body }),
    params(resource)
  );
}

/** 대표 문서 한 건의 생성→목록→단건→수정→전이→허용 안 된 전이→취소와 거부 경로를 모두 주행한다. */
export async function runFlow(env: PlanEnv, t: Tokens, s: FlowSpec): Promise<void> {
  const co = env.seed.companyAId;
  const base = { companyId: co };

  const createRes = await post(env, t.tokenA, s.resource, s.createBody);
  expect(createRes.status).toBe(201);
  const created = await createRes.json();
  expect(created.row_version).toBe('1');
  expect(created.status).toBe(s.initialStatus);
  if (s.docPrefix) {
    expect(created.document_no).toMatch(new RegExp(`^${s.docPrefix}-\\d{4}-\\d{8}$`));
  }
  const id = created.id as string;

  // 서버 공급 열을 본문에 넣으면 400 이고 쓰기는 0 이다.
  for (const [key, value] of Object.entries(FORBIDDEN_KEYS)) {
    const before = await countRows(env.testDbName, s.table);
    const res = await post(env, t.tokenA, s.resource, { ...s.createBody, [key]: value });
    expect(res.status, `${key} 를 받으면 안 된다`).toBe(400);
    expect(await countRows(env.testDbName, s.table)).toBe(before);
  }

  const list = await getList(
    makeReq({ method: 'GET', url: `/api/v2/r/${s.resource}`, token: t.tokenA, ...base, search: { limit: 200 } }),
    params(s.resource)
  );
  expect(list.status).toBe(200);
  expect((await list.json()).rows.map((r: any) => r.id)).toContain(id);

  const detailReq = (token: string, companyId: string) =>
    getDetail(
      makeReq({ method: 'GET', url: `/api/v2/r/${s.resource}/${id}`, token, companyId }),
      params(s.resource, id)
    );
  const detail = await detailReq(t.tokenA, co);
  expect(detail.status).toBe(200);
  expect((await detail.json()).id).toBe(id);

  const patchRes = await updateResource(
    makeReq({
      method: 'PATCH', url: `/api/v2/r/${s.resource}/${id}`, token: t.tokenA, ...base,
      body: { row_version: 1, ...s.patchBody },
    }),
    params(s.resource, id)
  );
  expect(patchRes.status).toBe(200);
  const patched = await patchRes.json();
  expect(patched.row_version).toBe('2');
  s.checkPatched(patched);

  const transit = (from: string, to: string) =>
    transitionResource(
      makeReq({
        method: 'POST', url: `/api/v2/r/${s.resource}/${id}/transition`, token: t.tokenA, ...base,
        body: { from, to },
      }),
      params(s.resource, id)
    );
  const ok = await transit(s.transition.from, s.transition.to);
  expect(ok.status).toBe(200);
  expect((await ok.json()).status).toBe(s.transition.to);
  const bad = await transit(s.transition.badFrom, s.transition.badTo);
  expect(bad.status).toBe(400);
  expect((await bad.json()).error?.code).toBe('TRANSITION_NOT_ALLOWED');

  const cancel = await cancelResource(
    makeReq({
      method: 'POST', url: `/api/v2/r/${s.resource}/${id}/cancel`, token: t.tokenA, ...base,
      body: { reason: '시험 취소' },
    }),
    params(s.resource, id)
  );
  expect(cancel.status).toBe(200);
  expect((await cancel.json()).cancelled_at).toBeDefined();

  // 다른 회사는 존재 여부도 알 수 없다(404).
  expect((await detailReq(t.tokenB, env.seed.companyBId)).status).toBe(404);

  // read 권한만 가진 멤버의 쓰기는 403, 쓰기 0.
  const before = await countRows(env.testDbName, s.table);
  expect((await post(env, t.tokenRead, s.resource, s.createBody)).status).toBe(403);
  expect(await countRows(env.testDbName, s.table)).toBe(before);

  // 읽기 전용 자원은 POST 405, 쓰기 0.
  const roBefore = await countRows(env.testDbName, s.readOnlyResource.table);
  expect((await post(env, t.tokenA, s.readOnlyResource.resource, {})).status).toBe(405);
  expect(await countRows(env.testDbName, s.readOnlyResource.table)).toBe(roBefore);
}

/** 가려야 할 열: 생성 응답·단건 응답에는 없고 DB 에는 실제로 있다. */
export async function checkHidden(
  env: PlanEnv, t: Tokens, resource: string, table: string, body: unknown, key: string
): Promise<void> {
  const res = await post(env, t.tokenA, resource, body);
  expect(res.status).toBe(201);
  const created = await res.json();
  expect(key in created).toBe(false);
  const detail = await getDetail(
    makeReq({ method: 'GET', url: `/api/v2/r/${resource}/${created.id}`, token: t.tokenA, companyId: env.seed.companyAId }),
    params(resource, created.id)
  );
  expect(key in (await detail.json())).toBe(false);
  expect((await readRow(env.testDbName, table, created.id))[key]).toBeDefined();
}
