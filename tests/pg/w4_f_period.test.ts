import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/journal-entries/route';
import { PATCH } from '../../src/app/api/v2/journal-entries/[id]/route';
import { POST as confirm } from '../../src/app/api/v2/journal-entries/[id]/confirm/route';
import { POST as reverse } from '../../src/app/api/v2/journal-entries/[id]/reverse/route';
import { POST as genericCreate } from '../../src/app/api/v2/r/[resource]/route';
import { POST as genericTransition } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as periods } from '../../src/app/api/v2/finance/periods/route';
import { counts, createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';
import { journalBody, savedJournal } from './fixtures/w4_f_seed';

describe('W4 accounting period guards', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  it('blocks generic create/POSTED transition', async () => {
    const res = await genericCreate(request(env, 'POST', 'r/journal-entries', {
      posting_date: '2026-11-09', description: 'bypass', idempotency_key: 'bypass' }),
    { params: Promise.resolve({ resource: 'journal-entries' }) });
    expect(res.status).toBe(405);
    const entry = await (await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).json();
    const transition = await genericTransition(request(env, 'POST', `r/journal-entries/${entry.id}/transition`,
      { from: 'DRAFT', to: 'POSTED' }), { params: Promise.resolve({ resource: 'journal-entries', id: entry.id }) });
    expect(transition.status).toBe(405);
  });

  it('protects both old/new dates, closed targets, and preserves header/lines/version', async () => {
    const entry = await (await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).json();
    const old = await savedJournal(env, entry.id);
    await env.admin.query(`INSERT INTO app.module_closing_lock(company_id,module_type,lock_year_month)
      VALUES($1,'ACCOUNTING','2026-11-01')`, [env.seed.companyAId]);
    try {
      const before = await counts(env);
      const input = { ...journalBody(env, '2026-12-01'), row_version: entry.row_version };
      expect((await PATCH(request(env, 'PATCH', `journal-entries/${entry.id}`, input), params(entry.id))).status).toBe(409);
      expect((await confirm(request(env, 'POST', `journal-entries/${entry.id}/confirm`,
        { row_version: entry.row_version }), params(entry.id))).status).toBe(409);
      expect((await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).status).toBe(409);
      expect(await savedJournal(env, entry.id)).toEqual(old);
      expect(await counts(env)).toEqual(before);
    } finally {
      await env.admin.query("DELETE FROM app.module_closing_lock WHERE company_id=$1 AND module_type='ACCOUNTING'",
        [env.seed.companyAId]);
    }
  });

  it.each(['closed', 'undefined', 'year'])('rejects %s accounting dates', async variant => {
    const sql = variant === 'year' ? 'UPDATE app.fiscal_year SET status=$1 WHERE company_id=$2'
      : variant === 'closed' ? 'UPDATE app.accounting_period SET status=$1 WHERE company_id=$2'
        : 'UPDATE app.accounting_period SET starts_on=$1 WHERE company_id=$2';
    await env.admin.query(sql, [variant === 'undefined' ? '2026-12-01' : 'CLOSED', env.seed.companyAId]);
    try {
      const before = await counts(env);
      expect((await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).status).toBe(409);
      expect(await counts(env)).toEqual(before);
    } finally {
      await env.admin.query(sql, [variant === 'undefined' ? '2020-01-01' : 'OPEN', env.seed.companyAId]);
    }
  });

  it('allows a correction in an open month while leaving a closed original untouched', async () => {
    const entry = await (await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).json();
    const postedRes = await confirm(request(env, 'POST', `journal-entries/${entry.id}/confirm`,
      { row_version: entry.row_version }), params(entry.id));
    expect(postedRes.status).toBe(200);
    const posted = await savedJournal(env, entry.id);
    await env.admin.query(`INSERT INTO app.module_closing_lock(company_id,module_type,lock_year_month)
      VALUES($1,'ACCOUNTING','2026-11-01')`, [env.seed.companyAId]);
    try {
      const body = { row_version: posted.row_version, posting_date: '2026-11-10', reason: 'correction' };
      expect((await reverse(request(env, 'POST', `journal-entries/${entry.id}/reverse`, body), params(entry.id))).status).toBe(409);
      expect((await reverse(request(env, 'POST', `journal-entries/${entry.id}/reverse`,
        { ...body, posting_date: '2026-12-01' }), params(entry.id))).status).toBe(201);
      expect(await savedJournal(env, entry.id)).toEqual(posted);
    } finally {
      await env.admin.query("DELETE FROM app.module_closing_lock WHERE company_id=$1 AND module_type='ACCOUNTING'",
        [env.seed.companyAId]);
    }
  });

  it('serializes closing against a concurrent journal edit', async () => {
    const entry = await (await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).json();
    const p = (await env.admin.query(`SELECT id,row_version::text FROM app.accounting_period WHERE company_id=$1`,
      [env.seed.companyAId])).rows[0];
    const result = await Promise.all([
      periods(request(env, 'POST', 'finance/periods', { action: 'CLOSE', period_id: p.id,
        row_version: p.row_version, reason: 'close' })),
      PATCH(request(env, 'PATCH', `journal-entries/${entry.id}`, { ...journalBody(env),
        row_version: entry.row_version }), params(entry.id)),
    ]);
    expect(result[0].status).toBe(409);
    expect(result[1].status).toBe(200);
    expect((await savedJournal(env, entry.id)).status).toBe('DRAFT');
  });
});
