import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { initMaster2Env, cleanupMaster2Env, M2Env } from './fixtures/pgr3_1_seed';
import { m2Client } from './fixtures/pgr3_1_client';

const hex = () => crypto.randomBytes(3).toString('hex');
const TODAY = new Date().toISOString().slice(0, 10);

describe('PGR3-1: master2 절별 대표 문서 흐름·보안', () => {
  let env: M2Env;
  let api: ReturnType<typeof m2Client>;
  const count = async (table: string) =>
    (await env.db.query(`SELECT count(*)::int AS c FROM app.${table}`)).rows[0].c as number;

  beforeAll(async () => {
    env = await initMaster2Env();
    api = m2Client(env);
  });
  afterAll(async () => {
    await cleanupMaster2Env(env);
  });

  // 생성 → 목록 → 단건 → 수정 → (상태 전이 → 허용 안 된 전이 400) → 취소
  async function flow(opts: {
    resource: string;
    body: any;
    patch: Record<string, unknown>;
    filter: Record<string, string>;
    transition?: { from: string; to: string; bad: { from: string; to: string } };
  }) {
    const { resource } = opts;
    const created = await api.create(resource, opts.body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.id as string;
    const list = await api.list(resource, opts.filter);
    expect(list.status).toBe(200);
    expect(list.body.rows.map((r: any) => r.id)).toContain(id);
    const got = await api.get(resource, id);
    expect(got.status).toBe(200);
    const patched = await api.patch(resource, id, { ...opts.patch, row_version: Number(created.body.row_version) });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(patched.body.row_version).toBe('2');
    if (opts.transition) {
      const t = opts.transition;
      const ok = await api.transition(resource, id, t.from, t.to);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.status).toBe(t.to);
      const bad = await api.transition(resource, id, t.bad.from, t.bad.to);
      expect(bad.status).toBe(400);
      expect(bad.body.error?.code).toBe('TRANSITION_NOT_ALLOWED');
    }
    const cancelled = await api.cancel(resource, id, '시험 취소');
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.cancelled_at).toBeDefined();
    return created.body;
  }

  it('2절 party-sites 흐름 (상태 열 없음 — 전이 단계 생략)', async () => {
    const code = `S-${hex()}`;
    await flow({
      resource: 'party-sites',
      body: { party_id: env.seed.partyId, site_code: code, name: '본사', valid_from: TODAY },
      patch: { name: '본사(수정)' },
      filter: { party_id: env.seed.partyId },
    });
  });

  it('3절 price-lists 흐름', async () => {
    await flow({
      resource: 'price-lists',
      body: { code: `PL-${hex()}`, name: '표준', currency_code: 'KRW', valid_from: TODAY },
      patch: { name: '표준(수정)' },
      filter: { status: 'DRAFT' },
      transition: { from: 'DRAFT', to: 'ACTIVE', bad: { from: 'ACTIVE', to: 'DRAFT' } },
    });
  });

  it('4절 crm-opportunities 흐름', async () => {
    await flow({
      resource: 'crm-opportunities',
      body: {
        opportunity_no: `OP-${hex()}`, party_id: env.seed.partyId, stage: '제안',
        probability: '30.50', expected_amount_krw: '1000000',
      },
      patch: { stage: '협상', probability: '60' },
      filter: { party_id: env.seed.partyId },
      transition: { from: 'OPEN', to: 'WON', bad: { from: 'WON', to: 'OPEN' } },
    });
  });

  it('10절 engineering-change-orders 흐름 (document_no 형식)', async () => {
    const created = await flow({
      resource: 'engineering-change-orders',
      body: { title: '도면 개정 ECO' },
      patch: { title: '도면 개정 ECO(수정)' },
      filter: { status: 'DRAFT' },
      transition: { from: 'DRAFT', to: 'IMPACT_REVIEW', bad: { from: 'IMPACT_REVIEW', to: 'DRAFT' } },
    });
    expect(created.document_no).toMatch(/^ECO-\d{4}-\d{8}$/);
  });

  it('20절 projects 흐름', async () => {
    await flow({
      resource: 'projects',
      body: { project_code: `PJ-${hex()}`, name: '구축', starts_on: TODAY },
      patch: { name: '구축(수정)' },
      filter: { status: 'PLANNED' },
      transition: { from: 'PLANNED', to: 'ACTIVE', bad: { from: 'ACTIVE', to: 'COMPLETED' } },
    });
  });

  it('서버 공급 열을 본문에 넣으면 400, 쓰기 0건', async () => {
    const cases: [string, string, any][] = [
      ['price-lists', 'price_list', { code: `PL-${hex()}`, name: 'x', currency_code: 'KRW', valid_from: TODAY }],
      ['engineering-change-orders', 'engineering_change_order', { title: 'x' }],
    ];
    for (const [resource, table, base] of cases) {
      const before = await count(table);
      for (const extra of [
        { company_id: env.seed.companyBId }, { branch_id: env.seed.branchAId },
        { created_by: env.seed.memberAId }, { status: 'ACTIVE' }, { document_no: 'X-1' },
      ]) {
        const r = await api.create(resource, { ...base, ...extra });
        expect(r.status, `${resource} ${Object.keys(extra)[0]}`).toBe(400);
      }
      expect(await count(table)).toBe(before);
    }
  });

  it('다른 회사 행은 GET·PATCH·transition·cancel 모두 404, 행 불변', async () => {
    const targets: [string, string, string, string, string][] = [
      ['party-sites', 'party_site', env.b.partySiteId, 'x', 'y'],
      ['price-lists', 'price_list', env.b.priceListId, 'DRAFT', 'ACTIVE'],
      ['crm-opportunities', 'crm_opportunity', env.b.opportunityId, 'OPEN', 'WON'],
      ['engineering-change-orders', 'engineering_change_order', env.b.ecoId, 'DRAFT', 'IMPACT_REVIEW'],
      ['projects', 'project', env.b.projectId, 'PLANNED', 'ACTIVE'],
    ];
    for (const [resource, table, id, from, to] of targets) {
      expect((await api.get(resource, id)).status, `${resource} get`).toBe(404);
      expect((await api.patch(resource, id, { row_version: 1 })).status, `${resource} patch`).toBe(404);
      if (resource !== 'party-sites') {
        expect((await api.transition(resource, id, from, to)).status, `${resource} transition`).toBe(404);
      }
      expect((await api.cancel(resource, id, '타사 취소 시도')).status, `${resource} cancel`).toBe(404);
      const row = (await env.db.query(`SELECT row_version::int AS v, cancelled_at FROM app.${table} WHERE id = $1`, [id])).rows[0];
      expect(row.v).toBe(1);
      expect(row.cancelled_at).toBeNull();
    }
  });

  it('read 권한만 있는 멤버 POST 는 403, 쓰기 0건', async () => {
    const ro = m2Client(env, env.tokenReadOnly);
    const before = await count('price_list');
    const r = await ro.create('price-lists', { code: `PL-${hex()}`, name: 'x', currency_code: 'KRW', valid_from: TODAY });
    expect(r.status).toBe(403);
    expect(await count('price_list')).toBe(before);
    expect((await ro.list('price-lists')).status).toBe(200);
  });

  it('readOnly 자원 POST 는 405, 쓰기 0건', async () => {
    const id = crypto.randomUUID();
    const bodies: [string, string, any][] = [
      ['party-bank-accounts', 'party_bank_account', { party_id: env.seed.partyId, bank_code: '004', masked_account: '***-1', key_version: 'v1' }],
      ['crm-stage-histories', 'crm_stage_history', { opportunity_id: id, to_stage: 'x', probability: '10' }],
      ['eco-impacts', 'eco_impact', { eco_id: id, resource_type: 'bom', resource_id: id, impact: {} }],
      ['drawing-revisions', 'drawing_revision', { item_id: env.seed.itemId, drawing_no: 'D-1', revision: 'A' }],
    ];
    for (const [resource, table, body] of bodies) {
      const before = await count(table);
      expect((await api.create(resource, body)).status, resource).toBe(405);
      expect(await count(table)).toBe(before);
    }
  });

  it('민감 열(암호문·해시)은 목록·단건 응답에 없다', async () => {
    const c = await api.create('party-contacts', { party_id: env.seed.partyId, name: '담당자', masked_contact: 'a***@x.com', valid_from: TODAY });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    await env.db.query(`UPDATE app.party_contact SET email_ciphertext = '\\x0102', phone_ciphertext = '\\x0304' WHERE id = $1`, [c.body.id]);
    const bankId = crypto.randomUUID();
    await env.db.query(
      `INSERT INTO app.party_bank_account (id, company_id, party_id, bank_code, account_ciphertext, account_hmac, masked_account, key_version)
       VALUES ($1, $2, $3, '004', '\\x0a', '\\x0b', '***-1', 'v1')`,
      [bankId, env.seed.companyAId, env.seed.partyId]
    );
    const rows = [
      ...(await api.list('party-contacts', { party_id: env.seed.partyId })).body.rows,
      (await api.get('party-contacts', c.body.id)).body,
      ...(await api.list('party-bank-accounts', { party_id: env.seed.partyId })).body.rows,
      (await api.get('party-bank-accounts', bankId)).body,
    ];
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      for (const k of ['email_ciphertext', 'phone_ciphertext', 'account_ciphertext', 'account_hmac']) {
        expect(Object.keys(row)).not.toContain(k);
      }
    }
  });
});
