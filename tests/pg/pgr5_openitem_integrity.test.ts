import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequest } from '../../src/server/db/withRequest';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { createEnv, destroyEnv, journal, run, read, pair, type OpenitemEnv } from './fixtures/pgr5_openitem_env';

describe('PGR5 openitem source integrity and branch isolation', () => {
  let env: OpenitemEnv;
  beforeAll(async () => { env = await createEnv(); });
  afterAll(async () => { await destroyEnv(env); });

  it('rejects a direct fabricated snapshot even in an approved app context', async () => {
    const source = await journal(env);
    await expect(withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, async client => {
      await client.query(`INSERT INTO app.open_item
        (company_id,party_id,journal_line_id,account_id,ledger_side,original_amount_krw)
        VALUES ($1,$2,$3,$4,'AR',1)`, [env.seed.companyAId, env.seed.partyId, source.line, env.seed.arAccountId]);
    })).rejects.toMatchObject({ code: '23514' });
    expect((await env.admin.query('SELECT count(*) FROM app.open_item WHERE journal_line_id=$1', [source.line])).rows[0].count).toBe('0');
  });

  it('rejects mutation of snapshots, allocations and final results', async () => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    const response = await run(env, { journal_entry_ids: [debit.entry, credit.entry],
      allocations: [pair(debit.line, credit.line, '100000')] });
    expect(response.status).toBe(201);
    const result = await response.json();
    const ctx = { user_id: env.seed.userAId, companyId: env.seed.companyAId };
    await expect(withRequest(ctx, client => client.query('UPDATE app.open_item SET original_amount_krw=1 WHERE id=$1',
      [result.items[0].id]))).rejects.toMatchObject({ code: '23514' });
    await expect(withRequest(ctx, client => client.query("UPDATE app.open_item SET status='OPEN' WHERE id=$1",
      [result.items[0].id]))).rejects.toMatchObject({ code: '23514' });
    await expect(withRequest(ctx, client => client.query('UPDATE app.open_item_allocation SET amount_krw=1 WHERE id=$1',
      [result.allocations[0].id]))).rejects.toMatchObject({ code: '23514' });
  });

  it('honors branch-only grants and prevents mixing another branch', async () => {
    const otherBranch = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id,company_id,tax_unit_id,code,name)
      VALUES ($1,$2,$3,'OTHER','Other')`, [otherBranch, env.seed.companyAId, env.seed.taxUnitAId]);
    await env.admin.query(`UPDATE app.permission_grant SET action='*',resource_type='open_item',
      scope_type='BRANCH',scope_id=$1 WHERE company_id=$2 AND member_id=$3`,
    [env.seed.branchAId, env.seed.companyAId, env.seed.memberNoPermId]);
    await env.admin.query(`INSERT INTO app.permission_grant
      (company_id,member_id,action,resource_type,scope_type,scope_id)
      VALUES ($1,$2,'*','open_item','BRANCH',$3)`,
    [env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    const branchEnv = { ...env, token: await createTestToken(env.seed.userNoPermId) };
    const ownSource = await journal(env, { branch: env.seed.branchAId });
    const otherSource = await journal(env, { branch: otherBranch });
    const key = crypto.randomUUID();
    expect((await run(env, { journal_entry_ids: [otherSource.entry] }, key)).status).toBe(201);
    expect((await run(branchEnv, { journal_entry_ids: [otherSource.entry] }, key,
      branchEnv.token, env.seed.branchAId)).status).toBe(404);
    expect((await run(branchEnv, { journal_entry_ids: [ownSource.entry] }, crypto.randomUUID(), branchEnv.token)).status).toBe(403);
    expect((await run(branchEnv, { journal_entry_ids: [ownSource.entry] }, crypto.randomUUID(), branchEnv.token, env.seed.branchAId)).status).toBe(201);
    expect((await run(branchEnv, { journal_entry_ids: [otherSource.entry] }, crypto.randomUUID(), branchEnv.token, env.seed.branchAId)).status).toBe(404);
    const rows = (await (await read(branchEnv, 'balances', {}, env.seed.branchAId)).json()).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].branch_id).toBe(env.seed.branchAId);
  });

  it('rejects a fabricated settled status and settlement before source dates in the DB', async () => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    const response = await run(env, { journal_entry_ids: [debit.entry, credit.entry] });
    expect(response.status).toBe(201);
    const rows = (await env.admin.query('SELECT id,journal_line_id FROM app.open_item WHERE journal_line_id=ANY($1::uuid[])',
      [[debit.line, credit.line]])).rows;
    const debitId = rows.find(row => row.journal_line_id === debit.line)!.id;
    const creditId = rows.find(row => row.journal_line_id === credit.line)!.id;
    const ctx = { user_id: env.seed.userAId, companyId: env.seed.companyAId };
    await expect(withRequest(ctx, client => client.query("UPDATE app.open_item SET status='SETTLED' WHERE id=$1",
      [debitId]))).rejects.toMatchObject({ code: '23514' });
    await expect(withRequest(ctx, client => client.query(`INSERT INTO app.open_item_allocation
      (company_id,debit_open_item_id,credit_open_item_id,amount_krw,allocated_on,idempotency_key)
      VALUES ($1,$2,$3,1,'2026-11-06',$4)`, [env.seed.companyAId, debitId, creditId, crypto.randomUUID()])))
      .rejects.toMatchObject({ code: '23514' });
  });
});
