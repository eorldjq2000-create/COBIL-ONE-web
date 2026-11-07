import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { openValuationDb, closeValuationDb, sampleMovements, movement,
  run, layers, type ValuationEnv } from './fixtures/pgr5_valuation_env';
import { closeMonth, counts } from './fixtures/pgr5_valuation_cases';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('PGR5 valuation database serialization triggers', () => {
  let env: ValuationEnv;
  beforeEach(async () => { env = await openValuationDb(); });
  afterEach(() => closeValuationDb(env));

  it.each(['posting', 'closing'])('conflicts with a real uncommitted %s transaction', async operation => {
    await sampleMovements(env);
    const holder = new Client({ ...adminConfig, database: env.name });
    await holder.connect();
    await holder.query('BEGIN');
    try {
      const transaction = { ...env, admin: holder };
      if (operation === 'posting') await movement(transaction, { date: '2026-11-04' });
      else await closeMonth(transaction);
      const before = await counts(env);
      expect((await run(env)).status).toBe(409);
      expect(await counts(env)).toEqual(before);
      expect(await layers(env)).toEqual([]);
    } finally { await holder.query('ROLLBACK'); await holder.end(); }
    expect((await run(env)).status).toBe(200);
  });

  it('does not overwrite a finalized earlier layer through reassignment to an open run', async () => {
    await sampleMovements(env);
    expect((await run(env)).status).toBe(200);
    await env.admin.query(`UPDATE app.inventory_valuation_run SET status='FINALIZED'`);
    const before = await layers(env);
    await expect(env.admin.query(`UPDATE app.inventory_valuation_layer SET valuation_run_id=NULL`))
      .rejects.toMatchObject({ code: '23514' });
    expect(await layers(env)).toEqual(before);
  });
});
