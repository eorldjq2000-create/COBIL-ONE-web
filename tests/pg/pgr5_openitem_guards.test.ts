import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedTestData } from './fixtures/seed';
import { createTestToken, makeReq } from './fixtures/pgr3_0_fixture';
import { GET } from '../../src/app/api/v2/engines/openitem/balances/route';
import { createEnv, destroyEnv, journal, run, pair, read, type OpenitemEnv } from './fixtures/pgr5_openitem_env';

describe('PGR5 openitem authorization, finalization and validation', () => {
  let env: OpenitemEnv;
  beforeAll(async () => { env = await createEnv(); });
  afterAll(async () => { await destroyEnv(env); });

  async function counts() {
    return (await env.admin.query(`SELECT
      (SELECT count(*) FROM app.open_item)::text AS items,
      (SELECT count(*) FROM app.open_item_allocation)::text AS allocations,
      (SELECT count(*) FROM app.outbox_event)::text AS outbox`)).rows[0];
  }

  it('denies members without approval and read grants with zero writes', async () => {
    const source = await journal(env);
    const before = await counts();
    expect((await run(env, { journal_entry_ids: [source.entry] }, 'denied', env.noPermission)).status).toBe(403);
    const req = makeReq({ method: 'GET', url: '/api/v2/engines/openitem/balances',
      companyId: env.seed.companyAId, token: env.noPermission });
    expect((await GET(req)).status).toBe(403);
    expect(await counts()).toEqual(before);
  });

  it('isolates another company in both source generation and reads', async () => {
    const otherSeed = await seedTestData(env.admin);
    await env.admin.query("UPDATE app.account SET control_type='AR' WHERE id=$1", [otherSeed.arAccountId]);
    const other = { ...env, seed: otherSeed, token: await createTestToken(otherSeed.userAId) };
    const ownSource = await journal(env);
    const otherSource = await journal(other);
    const before = await counts();
    expect((await run(env, { journal_entry_ids: [ownSource.entry, otherSource.entry] })).status).toBe(404);
    expect(await counts()).toEqual(before);
    expect((await run(other, { journal_entry_ids: [otherSource.entry] })).status).toBe(201);
    expect((await (await read(env, 'balances', { journal_entry_id: otherSource.entry })).json()).rows).toEqual([]);
    const credit = await journal(env, { credit: true });
    expect((await run(env, { allocations: [pair(otherSource.line, credit.line)] })).status).toBe(404);
  });

  it('rejects DRAFT input and regeneration of an existing snapshot', async () => {
    const draft = await journal(env, { draft: true });
    const posted = await journal(env);
    let before = await counts();
    expect((await run(env, { journal_entry_ids: [draft.entry] })).status).toBe(409);
    expect(await counts()).toEqual(before);
    expect((await run(env, { journal_entry_ids: [posted.entry] })).status).toBe(201);
    before = await counts();
    expect((await run(env, { journal_entry_ids: [posted.entry] })).status).toBe(409);
    expect(await counts()).toEqual(before);
  });

  it.each(['period', 'year', 'module'] as const)('rejects %s closing with zero settlement writes', async kind => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    expect((await run(env, { journal_entry_ids: [debit.entry, credit.entry] })).status).toBe(201);
    const lockId = crypto.randomUUID();
    if (kind === 'module') {
      await env.admin.query(`INSERT INTO app.module_closing_lock (id,company_id,module_type,lock_year_month)
        VALUES ($1,$2,'ACCOUNTING','2026-11-01')`, [lockId, env.seed.companyAId]);
    } else {
      const table = kind === 'period' ? 'accounting_period' : 'fiscal_year';
      await env.admin.query(`UPDATE app.${table} SET status='CLOSED' WHERE company_id=$1`, [env.seed.companyAId]);
    }
    try {
      const before = await counts();
      expect((await run(env, { allocations: [pair(debit.line, credit.line)] })).status).toBe(409);
      expect(await counts()).toEqual(before);
    } finally {
      if (kind === 'module') {
        await env.admin.query('UPDATE app.module_closing_lock SET is_locked=false WHERE id=$1', [lockId]);
      } else {
        const table = kind === 'period' ? 'accounting_period' : 'fiscal_year';
        await env.admin.query(`UPDATE app.${table} SET status='OPEN' WHERE company_id=$1`, [env.seed.companyAId]);
      }
    }
  });

  it.each([{}, null, { journal_entry_ids: [' '] }, { journal_entry_ids: [] }])('rejects empty or malformed input %j', async body => {
    const before = await counts();
    expect((await run(env, body)).status).toBe(400);
    expect(await counts()).toEqual(before);
  });

  it('requires the idempotency key and rejects an altered body under the same key', async () => {
    const source = await journal(env);
    expect((await run(env, { journal_entry_ids: [source.entry] }, '')).status).toBe(400);
    expect((await run(env, { journal_entry_ids: [source.entry] }, 'body-bound')).status).toBe(201);
    const before = await counts();
    expect((await run(env, { journal_entry_ids: [source.entry], allocated_on: '2026-11-06' }, 'body-bound')).status).toBe(409);
    expect(await counts()).toEqual(before);
  });
});
