import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeVatDb, counts, initVatDb, invoice, type VatEnv } from './fixtures/pgr5_vat_db';
import { period, run } from './fixtures/pgr5_vat_api';

describe('PGR5 VAT concurrency and frozen snapshots', () => {
  let env: VatEnv;
  beforeAll(async () => { env = await initVatDb(); });
  afterAll(async () => { await closeVatDb(env); });

  it('two distinct concurrent requests create one version', async () => {
    await invoice(env);
    const results = await Promise.all([run(env), run(env)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await counts(env)).toEqual({ headers: 1, lines: 1 });
  });

  it('two simultaneous requests sharing an idempotency key create one result', async () => {
    const body = period(env, '2026-04-01', '2026-06-30');
    await invoice(env, { date: '2026-05-01' });
    const results = await Promise.all([run(env, body, { key: 'concurrent-idem' }),
      run(env, body, { key: 'concurrent-idem' })]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(results[0].body.id).toBe(results[1].body.id);
    expect(await counts(env)).toEqual({ headers: 2, lines: 2 });
  });

  it.each(['REVIEWED', 'FILED', 'AMENDED'])('rejects rerun overlapping %s results', async (status) => {
    const dates: Record<string, [string, string]> = {
      REVIEWED: ['2027-01-01', '2027-03-31'], FILED: ['2027-04-01', '2027-06-30'],
      AMENDED: ['2027-07-01', '2027-09-30'],
    };
    const [start, end] = dates[status];
    const res = await run(env, period(env, start, end));
    expect(res.status).toBe(201);
    if (status === 'FILED') await env.admin.query(`UPDATE app.vat_return SET status='REVIEWED' WHERE id=$1`, [res.body.id]);
    await env.admin.query('UPDATE app.vat_return SET status=$2 WHERE id=$1', [res.body.id, status]);
    const before = await counts(env);
    expect((await run(env, { ...period(env, start, end), expected_version: 1 })).status).toBe(409);
    expect(await counts(env)).toEqual(before);
    await expect(env.admin.query(`UPDATE app.vat_return SET status='DRAFT' WHERE id=$1`, [res.body.id])).rejects.toThrow();
  });

  it('blocks closed months anywhere inside a half-year', async () => {
    await env.admin.query(`INSERT INTO app.module_closing_lock (company_id, module_type, lock_year_month)
      VALUES ($1,'PURCHASE','2028-02-01')`, [env.seed.companyAId]);
    const before = await counts(env);
    expect((await run(env, period(env, '2028-01-01', '2028-06-30'))).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('keeps draft engine headers and lines immutable and prevents appended source duplicates', async () => {
    const head = await env.admin.query('SELECT id FROM app.vat_return WHERE source_count=1 LIMIT 1');
    const id = head.rows[0].id;
    await expect(env.admin.query('UPDATE app.vat_return SET payable_tax_krw=999 WHERE id=$1', [id])).rejects.toThrow();
    await expect(env.admin.query('UPDATE app.vat_return_line SET tax_amount_krw=999 WHERE vat_return_id=$1', [id])).rejects.toThrow();
    await expect(env.admin.query(`INSERT INTO app.vat_return_line
      (company_id, vat_return_id, tax_code_id, source_type, source_id, supply_amount_krw, tax_amount_krw)
      SELECT company_id, vat_return_id, tax_code_id, source_type, source_id, 1, 1
      FROM app.vat_return_line WHERE vat_return_id=$1`, [id])).rejects.toThrow();
  });

  it('rolls back header, lines and document number when a line write fails', async () => {
    await invoice(env, { date: '2029-01-01' });
    const before = await counts(env);
    const sequence = await env.admin.query(`SELECT next_value FROM app.document_sequence WHERE document_type='VAT' AND fiscal_year=2029`);
    await env.admin.query(`CREATE FUNCTION app.vat_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'private-test-error' USING ERRCODE='23514'; END $$;
      CREATE TRIGGER z_vat_test_fail BEFORE INSERT ON app.vat_return_line FOR EACH ROW EXECUTE FUNCTION app.vat_test_fail()`);
    try {
      const res = await run(env, period(env, '2029-01-01', '2029-03-31'), { key: 'retry-after-failure' });
      expect(res.status).toBe(409);
      expect(JSON.stringify(res.body)).not.toContain('private-test-error');
      expect(await counts(env)).toEqual(before);
      const after = await env.admin.query(`SELECT next_value FROM app.document_sequence WHERE document_type='VAT' AND fiscal_year=2029`);
      expect(after.rows).toEqual(sequence.rows);
    } finally { await env.admin.query('DROP TRIGGER z_vat_test_fail ON app.vat_return_line'); }
    expect((await run(env, period(env, '2029-01-01', '2029-03-31'), { key: 'retry-after-failure' })).status).toBe(201);
  });
});
