import { expect } from 'vitest';
import { makeReq } from './pgr3_0_fixture';
import { countRows, sql, R3Env } from './pgr3_3_seed';
import {
  GET as getList,
  POST as createResource,
} from '../../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as cancelResource } from '../../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';

export function makeApi(token: string, companyId: string) {
  const ctx = (resource: string, id?: string) => ({
    params: Promise.resolve(id ? { resource, id } : { resource }) as any,
  });
  const req = (method: string, url: string, body?: any, search?: any) =>
    makeReq({ method, url, token, companyId, body, search });
  return {
    list: (r: string, search?: Record<string, string>) =>
      getList(req('GET', `/api/v2/r/${r}`, undefined, search), ctx(r)),
    create: (r: string, body: any) =>
      createResource(req('POST', `/api/v2/r/${r}`, body), ctx(r)),
    get: (r: string, id: string) =>
      getDetail(req('GET', `/api/v2/r/${r}/${id}`), ctx(r, id)),
    patch: (r: string, id: string, body: any) =>
      updateResource(req('PATCH', `/api/v2/r/${r}/${id}`, body), ctx(r, id)),
    transition: (r: string, id: string, from: string, to: string) =>
      transitionResource(
        req('POST', `/api/v2/r/${r}/${id}/transition`, { from, to }),
        ctx(r, id)
      ),
    cancel: (r: string, id: string, reason: string) =>
      cancelResource(
        req('POST', `/api/v2/r/${r}/${id}/cancel`, { reason }),
        ctx(r, id)
      ),
  };
}

export interface FlowCfg {
  resource: string;
  table: string;
  docPrefix: string;
  initial: string;
  createBody: Record<string, any>;
  patchBody: Record<string, any>;
  step: [string, string]; // 허용 전이
  badStep: [string, string]; // 허용 안 된 전이
}

const SERVER_KEYS: Record<string, any> = {
  company_id: '00000000-0000-4000-8000-000000000000',
  branch_id: '00000000-0000-4000-8000-000000000000',
  created_by: '00000000-0000-4000-8000-000000000000',
  status: 'POSTED',
  document_no: 'HACK-0001',
};

// 대표 문서 흐름: 생성→목록→단건→수정→전이→금지전이→다른 회사→취소 + 거부 경로(쓰기 0).
export async function runDocFlow(env: R3Env, cfg: FlowCfg) {
  const a = makeApi(env.tokenA, env.seed.companyAId);
  const ro = makeApi(env.tokenRO, env.seed.companyAId);
  const other = makeApi(env.tokenB, env.seed.companyBId);
  const r = cfg.resource;

  const before = await countRows(env, cfg.table);
  for (const [k, v] of Object.entries(SERVER_KEYS)) {
    const res = await a.create(r, { ...cfg.createBody, [k]: v });
    expect(res.status, `서버 공급 열 ${k}`).toBe(400);
  }
  expect((await ro.create(r, cfg.createBody)).status).toBe(403);
  expect(await countRows(env, cfg.table)).toBe(before);

  const res = await a.create(r, cfg.createBody);
  expect(res.status).toBe(201);
  const created = await res.json();
  expect(created.document_no).toMatch(
    new RegExp(`^${cfg.docPrefix}-\\d{4}-\\d{8}$`)
  );
  expect(created.status).toBe(cfg.initial);
  expect(created.row_version).toBe('1');
  expect(await countRows(env, cfg.table)).toBe(before + 1);
  const id = created.id as string;

  const list = await a.list(r, { status: cfg.initial });
  expect(list.status).toBe(200);
  expect((await list.json()).rows.map((x: any) => x.id)).toContain(id);

  const one = await a.get(r, id);
  expect(one.status).toBe(200);
  expect((await one.json()).id).toBe(id);

  const patched = await a.patch(r, id, { row_version: 1, ...cfg.patchBody });
  expect(patched.status).toBe(200);
  const pj = await patched.json();
  expect(pj.row_version).toBe('2');
  for (const k of Object.keys(cfg.patchBody)) {
    // date 열은 JSON 에서 시간대가 섞이므로 DB 문자열로 대조한다.
    const [row] = await sql(
      env,
      `SELECT "${k}"::text AS v FROM app."${cfg.table}" WHERE id = $1`,
      [id]
    );
    expect(row.v).toBe(String(cfg.patchBody[k]));
  }

  const tr = await a.transition(r, id, cfg.step[0], cfg.step[1]);
  expect(tr.status).toBe(200);
  expect((await tr.json()).status).toBe(cfg.step[1]);

  const bad = await a.transition(r, id, cfg.badStep[0], cfg.badStep[1]);
  expect(bad.status).toBe(400);
  expect((await bad.json()).error?.code).toBe('TRANSITION_NOT_ALLOWED');

  expect((await other.get(r, id)).status).toBe(404);

  const cancelled = await a.cancel(r, id, '시험 취소');
  expect(cancelled.status).toBe(200);
  expect((await cancelled.json()).cancelled_at).toBeDefined();
  return { id, api: a };
}

// readOnly 자원은 POST 405 이고 쓰기 0건.
export async function expectReadOnlyPost(
  env: R3Env,
  resource: string,
  table: string,
  body: Record<string, any>
) {
  const before = await countRows(env, table);
  const res = await makeApi(env.tokenA, env.seed.companyAId).create(resource, body);
  expect(res.status).toBe(405);
  expect(await countRows(env, table)).toBe(before);
}
