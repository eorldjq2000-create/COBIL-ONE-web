import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { openValuationDb, closeValuationDb, sampleMovements, movement,
  request, run, layers, type ValuationEnv } from './fixtures/pgr5_valuation_env';
import { scope, counts } from './fixtures/pgr5_valuation_cases';
import { adminConfig } from './fixtures/pgr3_0_fixture';
import { POST } from '../../src/app/api/v2/engines/valuation/run/route';
import { GET as list } from '../../src/app/api/v2/engines/valuation/route';
import { GET as detail } from '../../src/app/api/v2/engines/valuation/[id]/route';

describe('PGR5 valuation permission and tenant boundaries', () => {
  let env: ValuationEnv;
  beforeEach(async () => { env = await openValuationDb(); });
  afterEach(() => closeValuationDb(env));

  it('rejects an active member without approve permission before any write', async () => {
    await sampleMovements(env);
    const before = await counts(env);
    expect((await run(env, '2026-11-01', 'denied', env.noPermission)).status).toBe(403);
    const req = request(env, 'GET');
    req.headers.set('authorization', `Bearer ${env.noPermission}`);
    expect((await list(req)).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('keeps company, branch and tax unit input and results separate', async () => {
    const other = await scope(env, env.seed.companyBId);
    const branch = await scope(env);
    await sampleMovements(env);
    await movement(other, { amount: '9999' });
    await movement(branch, { amount: '7777' });
    const own = await run(env);
    expect(own.status).toBe(200);
    expect((await own.json()).summary.inventory_value_krw).toBe('2850');
    expect((await layers(env)).every(row => row.company_id === env.seed.companyAId &&
      row.branch_id === env.seed.branchAId && row.tax_unit_id === env.seed.taxUnitAId)).toBe(true);
    const foreignResponse = await run(other);
    expect(foreignResponse.status).toBe(200);
    const foreign = (await foreignResponse.json()).run.id;
    expect((await detail(request(env, 'GET', '/' + foreign), { params: Promise.resolve({ id: foreign }) })).status).toBe(404);
    const listed = await list(request(env, 'GET', '?tax_unit_id=' + env.seed.taxUnitAId));
    expect((await listed.json()).rows).toHaveLength(1);
    const before = await counts(env);
    expect((await POST(request(env, 'POST', '/run', {
      from_date: '2026-11-01', tax_unit_id: other.seed.taxUnitAId,
    }))).status).toBe(400);
    expect(await counts(env)).toEqual(before);
  });

  it('does not grant a branch member access to another branch or a null scope', async () => {
    const branch = await scope(env);
    await sampleMovements(env);
    await env.admin.query(`UPDATE app.permission_grant SET scope_type='BRANCH',scope_id=$1
      WHERE company_id=$2 AND member_id=$3`, [env.seed.branchAId, env.seed.companyAId, env.seed.memberAId]);
    expect((await run(env)).status).toBe(200);
    const before = await counts(env);
    // 0031에서 타 지점 헤더 전송 시 begin_request가 42501 예외를 발생시켜 라우트가 403 FORBIDDEN 거부(쓰기 0) 반환
    expect((await run(branch)).status).toBe(403);
    const noBranch = request(env);
    noBranch.headers.delete('x-branch-id');
    expect((await POST(noBranch)).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('requires a verified context and approve permission for direct result writes', async () => {
    const app = new Client({ ...adminConfig, user: 'cobil_app', database: env.name });
    await app.connect();
    const sql = `INSERT INTO app.inventory_valuation_run
      (company_id,branch_id,tax_unit_id,from_date,through_date,rounding,rows_written,summary)
      VALUES ($1,$2,$3,'2026-11-01','2026-11-01','ROUND',0,'{}')`;
    const values = [env.seed.companyAId, env.seed.branchAId, env.seed.taxUnitAId];
    try {
      await expect(app.query(sql, values)).rejects.toMatchObject({ code: '42501' });
      await app.query('BEGIN');
      await app.query('SELECT app.begin_request($1,$2,$3)',
        [env.seed.userNoPermId, env.seed.companyAId, env.seed.branchAId]);
      await expect(app.query(sql, values)).rejects.toMatchObject({ code: '42501' });
      await app.query('ROLLBACK');
    } finally { await app.end(); }
    expect((await counts(env)).runs).toBe(0);
  });

  it('rejects invalid read identifiers and duplicate or encoded list filters', async () => {
    for (const path of ['?tax_unit_id=', '?tax_unit_id=%2C', '?tax_unit_id=null',
      '?limit=0', '?limit=101', '?tax_unit_id=' + env.seed.taxUnitAId + '&tax_unit_id=' + env.seed.taxUnitAId]) {
      expect((await list(request(env, 'GET', path))).status).toBe(400);
    }
    expect((await detail(request(env, 'GET', '/bad'), { params: Promise.resolve({ id: 'bad' }) })).status).toBe(400);
  });
});
