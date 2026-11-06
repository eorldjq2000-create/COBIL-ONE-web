import { expect } from 'vitest';
import { createTestToken, type TestEnv } from './pgr3_0_fixture';
import { requestResource } from './pgr3_5_api';
import { openQualityFinanceAdmin, rowCount } from './pgr3_5_db';

export interface Actors { token: string; otherToken: string; readerToken: string }

export async function makeActors(env: TestEnv): Promise<Actors> {
  return {
    token: await createTestToken(env.seed.userAId),
    otherToken: await createTestToken(env.seed.userBId),
    readerToken: await createTestToken(env.readOnlyUserAuthId),
  };
}

const SERVER_FIELDS = ['company_id', 'branch_id', 'created_by', 'status', 'document_no'];

export async function create(env: TestEnv, token: string, resource: string, body: Record<string, unknown>) {
  const res = await requestResource(env, { resource, token, method: 'POST', body });
  const json = await res.json();
  return { status: res.status, json };
}

// 생성 본문에 서버 공급 열을 넣으면 400, 읽기 권한만 있으면 403 — 둘 다 쓰기 0.
export async function expectWriteGuards(
  env: TestEnv, actors: Actors, resource: string, table: string, body: Record<string, unknown>
) {
  const admin = await openQualityFinanceAdmin(env);
  try {
    const before = await rowCount(admin, table);
    for (const field of SERVER_FIELDS) {
      const forged = await create(env, actors.token, resource, { ...body, [field]: field === 'status' ? 'DRAFT' : env.seed.companyBId });
      expect(forged.status, `${resource} 위조 ${field}`).toBe(400);
    }
    const denied = await create(env, actors.readerToken, resource, body);
    expect(denied.status).toBe(403);
    expect(await rowCount(admin, table)).toBe(before);
  } finally {
    await admin.end();
  }
}

// readOnly 자원은 405 이고 행 수가 변하지 않는다.
export async function expectReadOnly(env: TestEnv, actors: Actors, resource: string, table: string) {
  const admin = await openQualityFinanceAdmin(env);
  try {
    const before = await rowCount(admin, table);
    const res = await create(env, actors.token, resource, {});
    expect(res.status).toBe(405);
    expect(res.json.error?.code).toBe('READ_ONLY_RESOURCE');
    expect(await rowCount(admin, table)).toBe(before);
  } finally {
    await admin.end();
  }
}

// 다른 회사 사용자는 404.
export async function expectOtherCompanyHidden(env: TestEnv, actors: Actors, resource: string, id: string) {
  const res = await requestResource(env, { resource, token: actors.otherToken, id, companyId: env.seed.companyBId });
  expect(res.status).toBe(404);
}

export interface Lifecycle {
  resource: string;
  body: Record<string, unknown>;
  patch?: Record<string, unknown>; // 없으면 updateSchema 가 없는 자원 — 405
  from: string;
  to: string;
  badTo: string;
  documentPrefix?: string; // 문서번호가 없는 자원은 생략
  beforeTransition?: (id: string) => Promise<void>;
}

// 생성 201 → 목록 → 단건 → 수정 → 전이 → 허용 안 된 전이 400 (취소는 호출부가 상태에 맞게).
export async function runLifecycle(env: TestEnv, actors: Actors, flow: Lifecycle) {
  const { token } = actors;
  const created = await create(env, token, flow.resource, flow.body);
  expect(created.status, JSON.stringify(created.json)).toBe(201);
  expect(created.json.document_no).toMatch(new RegExp(`^${flow.documentPrefix}-\\d{4}-\\d+$`));
  const id: string = created.json.id;

  const list = await (await requestResource(env, { resource: flow.resource, token })).json();
  expect(list.rows.map((row: { id: string }) => row.id)).toContain(id);
  const detail = await requestResource(env, { resource: flow.resource, token, id });
  expect(detail.status).toBe(200);

  const patched = await requestResource(env, {
    resource: flow.resource, token, id, method: 'PATCH',
    body: { row_version: Number(created.json.row_version), ...flow.patch },
  });
  const patchBody = JSON.stringify(await patched.clone().json());
  expect(patched.status, patchBody).toBe(flow.patch ? 200 : 405);

  if (flow.beforeTransition) {
    await flow.beforeTransition(id);
  }

  const moved = await requestResource(env, { resource: flow.resource, token, id, action: 'transition', body: { from: flow.from, to: flow.to } });
  expect(moved.status, JSON.stringify(await moved.clone().json())).toBe(200);
  expect((await moved.json()).status).toBe(flow.to);

  const bad = await requestResource(env, { resource: flow.resource, token, id, action: 'transition', body: { from: flow.to, to: flow.badTo } });
  expect(bad.status).toBe(400);
  expect((await bad.json()).error?.code).toBe('TRANSITION_NOT_ALLOWED');
  return { id, created: created.json };
}

export async function cancelRow(env: TestEnv, token: string, resource: string, id: string) {
  const res = await requestResource(env, { resource, token, id, action: 'cancel', body: { reason: 'PGR3-5 시험 취소' } });
  return { status: res.status, json: await res.json() };
}
