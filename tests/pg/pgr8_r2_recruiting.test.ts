import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initR8R2Db, cleanupR8R2Db, R8R2Env } from './fixtures/pgr8_r2_fixture';
import { api } from './fixtures/pgr3_7_helper';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('PGR8-R2: 지원자 개인정보와 지원 상태 전이', () => {
  let env: R8R2Env;
  beforeAll(async () => { env = await initR8R2Db(); });
  afterAll(async () => { await cleanupR8R2Db(env?.testDbName); });
  const own = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('candidates: 읽기 전용, 단건·목록에서 성명 암호문과 이메일 해시 숨김', async () => {
    expect((await api.create('candidates', { ...own(), body: {} })).status).toBe(405);
    const candGet = await api.get('candidates', { ...own(), id: env.ids.candidate });
    expect(candGet.status).toBe(200);
    expect(candGet.body.name_ciphertext).toBeUndefined();
    expect(candGet.body.email_hmac).toBeUndefined();
    expect(candGet.body.contact_masked).toBe('010-****-5678');
    expect(candGet.body.name).toBeUndefined();
    const list = await api.list('candidates', own());
    expect(list.status).toBe(200);
    expect(list.body.rows.some((r: any) => r.id === env.ids.candidate)).toBe(true);
    for (const row of list.body.rows) {
      expect(row.name_ciphertext).toBeUndefined();
      expect(row.email_hmac).toBeUndefined();
      expect(row.name).toBeUndefined();
    }
    const patch = await api.patch('candidates', { ...own(), id: env.ids.candidate, body: { row_version: 1, name: '원문' } });
    expect(patch.status).toBe(405);
  });

  it('applications: 별도 stage 없이 생성·수정·연속 status 전이, 금지 전이와 회사 격리', async () => {
    const body = { job_posting_id: env.ids.posting, candidate_id: env.ids.candidate, applied_at: '2026-03-01T09:00:00Z' };
    for (const stage of ['APPLIED', 'SCREENING', 'INTERVIEW', 'HIRED', 'REJECTED', 'OFFERED', 'WITHDRAWN']) {
      expect((await api.create('applications', { ...own(), body: { ...body, stage } })).status, stage).toBe(400);
    }
    const appRes = await api.create('applications', { ...own(), body });
    expect(appRes.status).toBe(201);
    const id = appRes.body.id;
    expect(appRes.body.stage).toBeUndefined();
    expect(appRes.body.status).toBe('APPLIED');
    const invalidPatch = await api.patch('applications', { ...own(), id, body: { row_version: 1, stage: 'SCREENING' } });
    expect(invalidPatch.status).toBe(400);
    const appliedAt = '2026-03-01T10:00:00Z';
    const patchRes = await api.patch('applications', { ...own(), id, body: { row_version: 1, applied_at: appliedAt } });
    expect(patchRes.status).toBe(200);
    expect(new Date(patchRes.body.applied_at).toISOString()).toBe(new Date(appliedAt).toISOString());
    const bad = await api.transition('applications', { ...own(), id, body: { from: 'APPLIED', to: 'HIRED' } });
    expect(bad.status).toBe(400);
    const states = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFERED', 'HIRED'];
    for (let i = 1; i < states.length; i++) {
      const transRes = await api.transition('applications', { ...own(), id, body: { from: states[i - 1], to: states[i] } });
      expect(transRes.status, states[i]).toBe(200);
      expect(transRes.body.status).toBe(states[i]);
      expect(transRes.body.stage).toBeUndefined();
    }
    const list = await api.list('applications', { ...own(), search: { status: 'HIRED' } });
    expect(list.status).toBe(200);
    expect(list.body.rows.find((r: any) => r.id === id)?.status).toBe('HIRED');
    const foreign = { token: env.tokenB, companyId: env.seed.companyBId };
    expect((await api.get('applications', { ...foreign, id })).status).toBe(404);
    const hidden = await api.list('applications', foreign);
    expect(hidden.status).toBe(200);
    expect(hidden.body.rows.some((r: any) => r.id === id)).toBe(false);
  });

  it('application 테이블에 중복 상태 stage 열이 없음', async () => {
    const pg = new Client({ ...adminConfig, database: env.testDbName });
    await pg.connect();
    try {
      const columns = await pg.query(`SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'app' AND table_name = 'application' AND column_name = 'stage'`);
      expect(columns.rows).toEqual([]);
    } finally { await pg.end(); }
  });
});
