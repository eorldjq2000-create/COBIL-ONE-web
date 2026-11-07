import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeVatDb, counts, initVatDb, invoice, type VatEnv } from './fixtures/pgr5_vat_db';
import { period, run } from './fixtures/pgr5_vat_api';

describe('PGR5 VAT variants and boundaries', () => {
  let env: VatEnv;
  beforeAll(async () => { env = await initVatDb(); });
  afterAll(async () => { await closeVatDb(env); });

  it.each([null, {}, { period_start: '' }, { period_start: ' 2026-01-01' },
    { period_end: '2026-02-30' }, { period_end: '2026-04-01' },
    { tax_unit_id: '%2C' }, { expected_version: -1 }, { unexpected: true }])
  ('rejects malformed inputs %j without writing', async (bad) => {
    const body = bad === null ? null : Object.keys(bad).length ? { ...period(env), ...bad } : {};
    expect((await run(env, body)).status).toBe(400);
    expect(await counts(env)).toEqual({ headers: 0, lines: 0 });
  });

  it('writes an empty quarter as a zero version and refuses stale versions', async () => {
    const res = await run(env);
    expect(res.status).toBe(201);
    expect(res.body.written).toEqual({ headers: 1, lines: 0 });
    expect(res.body.summary.netVatPayable).toBe('0');
    expect((await run(env)).status).toBe(409);
    expect(await counts(env)).toEqual({ headers: 1, lines: 0 });
  });

  it('includes both period boundaries, only ISSUED/TRANSMITTED, and all tax classes', async () => {
    await invoice(env, { date: '2026-04-01', supply: '1000', tax: '100' });
    await invoice(env, { date: '2026-06-30', supply: '400', tax: '40', direction: 'PURCHASE', status: 'TRANSMITTED' });
    await invoice(env, { date: '2026-05-01', supply: '300', tax: '30', direction: 'PURCHASE', deductible: false });
    await invoice(env, { date: '2026-05-01', supply: '20', tax: '0', taxType: 'ZERO_RATE' });
    await invoice(env, { date: '2026-05-01', supply: '30', tax: '0', taxType: 'EXEMPT' });
    for (const [date, status] of [['2026-03-31', 'ISSUED'], ['2026-07-01', 'TRANSMITTED'],
      ['2026-05-01', 'DRAFT'], ['2026-05-01', 'FAILED'], ['2026-05-01', 'QUEUED'], ['2026-05-01', 'CANCELLED']]) {
      await invoice(env, { date, status, supply: '9000', tax: '900' });
    }
    const res = await run(env, period(env, '2026-04-01', '2026-06-30'));
    expect(res.status).toBe(201);
    expect(res.body.written.lines).toBe(5);
    expect(res.body.summary).toMatchObject({ salesSupply: '1050', salesVat: '100',
      purchaseSupply: '700', purchaseVat: '70', deductibleVat: '40', nonDeductibleVat: '30', netVatPayable: '60' });
    expect(res.body.groups).toHaveLength(5);
  });

  it('preserves bigint maximum, then rejects an overflowing version with no partial rows', async () => {
    const body = period(env, '2027-01-01', '2027-06-30');
    await invoice(env, { date: '2027-01-01', supply: '9223372036854775807', tax: '0' });
    const res = await run(env, body);
    expect(res.status).toBe(201);
    expect(res.body.summary.salesSupply).toBe('9223372036854775807');
    const before = await counts(env);
    await invoice(env, { date: '2027-06-30', supply: '1', tax: '0' });
    expect((await run(env, { ...body, expected_version: 1 })).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('fails closed for unclassified invoices', async () => {
    await invoice(env, { date: '2027-10-01', direction: null });
    const before = await counts(env);
    expect((await run(env, period(env, '2027-10-01', '2027-12-31'))).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });
});
