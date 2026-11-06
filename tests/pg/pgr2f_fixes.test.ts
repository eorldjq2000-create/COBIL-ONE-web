import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { makeRequest, setupTestEnvironment, teardownTestEnvironment, type TestEnv } from './fixtures/pgr2b_helper';
import { POST as postImports } from '../../src/app/api/v2/imports/route';
import { PUT as putMapping } from '../../src/app/api/v2/imports/[id]/mapping/route';
import { POST as postValidate } from '../../src/app/api/v2/imports/[id]/validate/route';
import { POST as postRun } from '../../src/app/api/v2/imports/[id]/run/route';

describe('PGR2F 가져오기 재검증 및 게시된 배분 보호', () => {
  let env: TestEnv;
  beforeAll(async () => { env = await setupTestEnvironment('fix'); });
  afterAll(async () => { await teardownTestEnvironment(env); });

  function request(path: string, method = 'POST', body: unknown = {}) {
    return makeRequest(`http://localhost/api/v2/imports${path}`, method,
      env.tokenA, env.seed.companyAId, body, randomUUID());
  }

  // 스키마의 미게시 상태명은 DRAFT가 아닌 PENDING이다.
  async function movement() {
    const id = randomUUID();
    await env.adminClient.query(
      `INSERT INTO app.stock_movement (id, company_id, branch_id, movement_no, item_id,
         to_location_id, quantity, movement_date, movement_type, source_type, source_id,
         status, idempotency_key)
       VALUES ($1::uuid, $2, $3, $1::text, $4, $5, 1, CURRENT_DATE, 'RECEIPT', 'PURCHASE',
         $1, 'PENDING', $1::text)`,
      [id, env.seed.companyAId, env.seed.branchAId, env.seed.itemId, env.seed.locationId]
    );
    return id;
  }

  async function postMovement(id: string) {
    await env.adminClient.query(`UPDATE app.stock_movement SET status = 'POSTED' WHERE id = $1`, [id]);
  }

  async function allocation(posted = false) {
    const parent = await movement();
    const id = randomUUID();
    await env.adminClient.query(
      `INSERT INTO app.stock_movement_allocation (id, company_id, stock_movement_id, quantity)
       VALUES ($1, $2, $3, 1)`, [id, env.seed.companyAId, parent]
    );
    if (posted) await postMovement(parent);
    return { id, parent };
  }

  async function allocationRows(id: string) {
    return (await env.adminClient.query(`SELECT * FROM app.stock_movement_allocation WHERE id = $1`, [id])).rows;
  }

  it('실패 원인이 남은 PARTIAL을 재검증하면 200, PARTIAL 유지, IMPORTED 행 불변', async () => {
    const uploaded = await postImports(request('', 'POST', {
      target_type: 'party', source_system: 'ECOUNT', file_name: 'fix.csv', mime: 'text/csv',
      content_base64: Buffer.from('코드,상호\r\nFIX-DUP,충돌업체\r\nFIX-OK,정상업체\r\n').toString('base64'),
    }));
    expect(uploaded.status).toBe(201);
    const { job_id: id } = await uploaded.json();
    const context = { params: Promise.resolve({ id }) };
    const mapped = await putMapping(request(`/${id}/mapping`, 'PUT', { mappings: [
      { source_column: '코드', target_field: 'party_code' },
      { source_column: '상호', target_field: 'legal_name' },
    ] }), context);
    expect(mapped.status).toBe(200);
    const validated = await postValidate(request(`/${id}/validate`), context);
    expect(validated.status).toBe(200);
    expect(await validated.json()).toEqual({ valid_rows: 2, failed_rows: 0 });
    await env.adminClient.query(
      `INSERT INTO app.party (company_id, party_code, legal_name, normalized_name)
       VALUES ($1, 'FIX-DUP', '충돌업체', '충돌업체')`, [env.seed.companyAId]
    );
    const run = await postRun(request(`/${id}/run`), context);
    expect(run.status).toBe(200);
    expect(await run.json()).toEqual({ imported: 1, failed: 1, status: 'PARTIAL' });
    const before = await env.adminClient.query(
      `SELECT * FROM app.import_row WHERE import_job_id = $1 ORDER BY row_no`, [id]
    );
    expect(before.rows.map(row => row.status)).toEqual(['FAILED', 'IMPORTED']);
    const revalidated = await postValidate(request(`/${id}/validate`), context);
    expect(revalidated.status).toBe(200);
    expect(await revalidated.json()).toEqual({ valid_rows: 0, failed_rows: 1 });
    const job = await env.adminClient.query(`SELECT status FROM app.import_job WHERE id = $1`, [id]);
    expect(job.rows[0].status).toBe('PARTIAL');
    const after = await env.adminClient.query(
      `SELECT * FROM app.import_row WHERE import_job_id = $1 ORDER BY row_no`, [id]
    );
    expect(after.rows[1]).toEqual(before.rows[1]);
    expect(after.rows[0].status).toBe('FAILED');
    expect(after.rows[0].validation_errors).toContain('ALREADY_EXISTS');
    const targets = await env.adminClient.query(
      `SELECT count(*)::int AS count FROM app.party WHERE company_id = $1 AND party_code = 'FIX-OK'`,
      [env.seed.companyAId]
    );
    expect(targets.rows[0].count).toBe(1);
  });

  it.each([
    { label: 'POSTED→PENDING', oldPosted: true, newPosted: false },
    { label: 'PENDING→POSTED', oldPosted: false, newPosted: true },
  ])('$label 배분 이동 거부 및 배분 행 변화 0', async ({ oldPosted, newPosted }) => {
    const original = await allocation(oldPosted);
    const destination = await movement();
    if (newPosted) await postMovement(destination);
    const before = await allocationRows(original.id);
    expect(before).toHaveLength(1);
    await expect(env.adminClient.query(
      `UPDATE app.stock_movement_allocation SET stock_movement_id = $1 WHERE id = $2`,
      [destination, original.id]
    )).rejects.toThrow(/확정\(POSTED\)된 수불의 배분/);
    expect(await allocationRows(original.id)).toEqual(before);
  });

  it('PENDING→PENDING 수불 간 배분 이동 성공', async () => {
    const original = await allocation();
    const destination = await movement();
    const before = await allocationRows(original.id);
    const updated = await env.adminClient.query(
      `UPDATE app.stock_movement_allocation SET stock_movement_id = $1 WHERE id = $2`,
      [destination, original.id]
    );
    expect(updated.rowCount).toBe(1);
    const after = await allocationRows(original.id);
    expect(after).toEqual([{ ...before[0], stock_movement_id: destination,
      row_version: String(BigInt(before[0].row_version) + BigInt(1)), updated_at: expect.any(Date),
    }]);
    expect(after[0].updated_at.getTime()).toBeGreaterThanOrEqual(before[0].updated_at.getTime());
  });

  it('POSTED 수불의 배분 DELETE 거부 및 배분 행 변화 0', async () => {
    const original = await allocation(true);
    const before = await allocationRows(original.id);
    expect(before).toHaveLength(1);
    await expect(env.adminClient.query(
      `DELETE FROM app.stock_movement_allocation WHERE id = $1`, [original.id]
    )).rejects.toThrow(/확정\(POSTED\)된 수불의 배분/);
    expect(await allocationRows(original.id)).toEqual(before);
  });

  it('배분 이동 트랜잭션이 끝날 때까지 기존·새 부모 모두 잠금 유지', async () => {
    const original = await allocation();
    const destination = await movement();
    const peer = new Client({ ...env.adminConfig, database: env.dbName });
    await peer.connect();
    try {
      await env.adminClient.query('BEGIN');
      await env.adminClient.query(
        `UPDATE app.stock_movement_allocation SET stock_movement_id = $1 WHERE id = $2`,
        [destination, original.id]
      );
      for (const parent of [original.parent, destination]) {
        await expect(peer.query(
          `SELECT id FROM app.stock_movement WHERE id = $1 FOR NO KEY UPDATE NOWAIT`, [parent]
        )).rejects.toMatchObject({ code: '55P03' });
      }
    } finally {
      await env.adminClient.query('ROLLBACK');
      await peer.end();
    }
    for (const parent of [original.parent, destination]) {
      expect((await env.adminClient.query(
        `SELECT id FROM app.stock_movement WHERE id = $1 FOR UPDATE NOWAIT`, [parent]
      )).rowCount).toBe(1);
    }
  });
});
