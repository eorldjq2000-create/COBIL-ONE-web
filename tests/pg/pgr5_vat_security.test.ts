import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeVatDb, counts, initVatDb, invoice, type VatEnv } from './fixtures/pgr5_vat_db';
import { get, period, run } from './fixtures/pgr5_vat_api';

describe('PGR5 VAT permissions and isolation', () => {
  let env: VatEnv;
  beforeAll(async () => { env = await initVatDb(); });
  afterAll(async () => { await closeVatDb(env); });

  it('denies members without approve and missing idempotency keys with zero writes', async () => {
    const before = await counts(env);
    expect((await run(env, period(env), { token: env.deniedToken })).status).toBe(403);
    expect((await run(env, period(env), { noKey: true })).status).toBe(400);
    expect((await get(env, undefined, { token: env.deniedToken })).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('refuses branch-limited aggregation instead of returning partial tax-unit figures', async () => {
    const before = await counts(env);
    expect((await run(env, period(env), { branchId: env.seed.branchAId })).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('isolates companies and tax units, and hides legal snapshots in all responses', async () => {
    await invoice(env, { supply: '1000', tax: '100' });
    await invoice(env, { companyId: env.seed.companyBId, taxUnitId: env.taxUnitBId,
      supply: '7777777', tax: '777777', status: 'TRANSMITTED' });
    const foreignUnit = await run(env, { ...period(env), tax_unit_id: env.taxUnitBId });
    expect(foreignUnit.status).toBe(404);
    const res = await run(env);
    expect(res.status).toBe(201);
    expect(res.body.written.lines).toBe(1);
    expect(res.body.summary.salesVat).toBe('100');
    const foreign = await get(env, res.body.id, { companyId: env.seed.companyBId, token: env.tokenB });
    expect(foreign.status).toBe(404);
    const own = await get(env, res.body.id);
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).not.toMatch(/1234567890|legal_snapshot|representative|business_number/);
    expect(await counts(env)).toEqual({ headers: 1, lines: 1 });
  });
});
