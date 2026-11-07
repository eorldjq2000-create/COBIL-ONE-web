import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeVatDb, counts, initVatDb, invoice, type VatEnv } from './fixtures/pgr5_vat_db';
import { get, period, run } from './fixtures/pgr5_vat_api';

describe('PGR5 VAT transaction and parity', () => {
  let env: VatEnv;
  beforeAll(async () => { env = await initVatDb(); });
  afterAll(async () => { await closeVatDb(env); });

  it('runs the ordinary parity case and persists source amounts atomically', async () => {
    const salesId = await invoice(env, { supply: '100000', tax: '10000' });
    const purchaseId = await invoice(env, { direction: 'PURCHASE', supply: '40000', tax: '4000' });
    const res = await run(env, period(env), { key: 'ordinary' });
    expect(res.status).toBe(201);
    expect(res.body.written).toEqual({ headers: 1, lines: 2 });
    expect(res.body.summary).toMatchObject({ salesSupply: '100000', salesVat: '10000',
      purchaseSupply: '40000', purchaseVat: '4000', deductibleVat: '4000', netVatPayable: '6000' });
    const rows = await env.admin.query('SELECT * FROM app.vat_return_line WHERE vat_return_id=$1 ORDER BY supply_amount_krw', [res.body.id]);
    expect(rows.rows.map((r) => [r.source_id, r.supply_amount_krw, r.tax_amount_krw]))
      .toEqual([[purchaseId, '40000', '4000'], [salesId, '100000', '10000']]);
    const head = await env.admin.query('SELECT * FROM app.vat_return WHERE id=$1', [res.body.id]);
    expect(head.rows[0]).toMatchObject({ calculation_version: 1, payable_tax_krw: '6000', source_count: 2 });
    expect(head.rows[0].document_no).toMatch(/^VAT-2026-\d{8}$/);
    const audit = await env.admin.query(`SELECT count(*)::int AS n FROM app.audit_event WHERE resource_id=ANY($1::uuid[])`,
      [[res.body.id, ...rows.rows.map((r) => r.id)]]);
    expect(audit.rows[0].n).toBe(3);
    const replay = await run(env, period(env), { key: 'ordinary' });
    expect(replay).toEqual(res);
    expect(await counts(env)).toEqual({ headers: 1, lines: 2 });
    expect((await get(env, res.body.id)).body.summary).toEqual(res.body.summary);
    expect((await get(env)).body.rows).toHaveLength(1);
    const newer = await run(env, { ...period(env), expected_version: 1 });
    expect(newer.status).toBe(201);
    expect(newer.body.version).toBe(2);
    expect(newer.body.id).not.toBe(res.body.id);
    expect(await counts(env)).toEqual({ headers: 2, lines: 4 });
  });

  it('preserves negative correction amounts and the original (second parity case)', async () => {
    const originalId = await invoice(env, { date: '2026-04-01', supply: '1000', tax: '100' });
    await invoice(env, { date: '2026-04-02', supply: '-200', tax: '-20', originalId });
    await invoice(env, { date: '2026-04-03', direction: 'PURCHASE', supply: '300', tax: '30' });
    const res = await run(env, period(env, '2026-04-01', '2026-06-30'));
    expect(res.status).toBe(201);
    expect(res.body.summary).toMatchObject({ salesSupply: '800', salesVat: '80',
      purchaseSupply: '300', purchaseVat: '30', netVatPayable: '50' });
    expect(res.body.written.lines).toBe(3);
  });

  it('keeps stored won rounding (third parity case)', async () => {
    await invoice(env, { date: '2026-07-01', supply: '15', tax: '2' });
    await invoice(env, { date: '2026-07-01', supply: '14', tax: '1' });
    await invoice(env, { date: '2026-07-01', direction: 'PURCHASE', supply: '5', tax: '1' });
    const res = await run(env, period(env, '2026-07-01', '2026-09-30'));
    expect(res.status).toBe(201);
    expect(res.body.summary).toMatchObject({ salesSupply: '29', salesVat: '3',
      purchaseSupply: '5', purchaseVat: '1', netVatPayable: '2' });
  });
});
