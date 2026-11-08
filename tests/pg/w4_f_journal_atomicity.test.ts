import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/journal-entries/route';
import { POST as confirm } from '../../src/app/api/v2/journal-entries/[id]/confirm/route';
import { POST as reverse } from '../../src/app/api/v2/journal-entries/[id]/reverse/route';
import { GET as ledger } from '../../src/app/api/v2/ledger/general-ledger/route';
import { GET as trial } from '../../src/app/api/v2/ledger/trial-balance/route';
import { counts, createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';
import { journalBody, savedJournal } from './fixtures/w4_f_seed';

describe('W4 journal transaction and concurrency', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  it('rolls back a real FK failure on the second line including audit/signals/idempotency', async () => {
    await env.admin.query('CREATE TABLE app.w4_test_line_numbers (n integer PRIMARY KEY)');
    await env.admin.query('INSERT INTO app.w4_test_line_numbers VALUES (1),(3)');
    await env.admin.query(`ALTER TABLE app.journal_line ADD CONSTRAINT w4_test_line_fk
      FOREIGN KEY(line_no) REFERENCES app.w4_test_line_numbers(n)`);
    try {
      const before = await counts(env);
      expect((await POST(request(env, 'POST', 'journal-entries', journalBody(env)))).status).toBe(500);
      expect(await counts(env)).toEqual(before);
    } finally {
      await env.admin.query('ALTER TABLE app.journal_line DROP CONSTRAINT w4_test_line_fk');
      await env.admin.query('DROP TABLE app.w4_test_line_numbers');
    }
  });

  it('replays the same key, rejects a changed body, and serializes distinct confirm/reverse keys', async () => {
    const key = crypto.randomUUID();
    const input = journalBody(env);
    const created = await POST(request(env, 'POST', 'journal-entries', input, key));
    expect(created.status).toBe(201);
    const entry = await created.json();
    const retry = await POST(request(env, 'POST', 'journal-entries', input, key));
    expect(await retry.json()).toEqual(entry);
    expect((await POST(request(env, 'POST', 'journal-entries',
      { ...input, header: { ...input.header, description: 'different' } }, key))).status).toBe(409);
    const responses = await Promise.all([1, 2].map(() => confirm(request(env, 'POST',
      `journal-entries/${entry.id}/confirm`, { row_version: entry.row_version }), params(entry.id))));
    expect(responses.map(res => res.status).sort()).toEqual([200, 409]);
    const posted = await savedJournal(env, entry.id);
    expect(posted.status).toBe('POSTED');
    const gl = await ledger(request(env, 'GET',
      `ledger/general-ledger?account_id=${env.accounts.cashId}&from=2026-11-01&to=2026-11-30`));
    expect((await gl.json()).closing_balance).toBe('1100');
    const tb = await trial(request(env, 'GET', 'ledger/trial-balance?from=2026-11-01&to=2026-11-30'));
    expect((await tb.json()).totals).toMatchObject({ period_debit: '1100', period_credit: '1100', balanced: true });
    const reversed = await Promise.all([1, 2].map(() => reverse(request(env, 'POST',
      `journal-entries/${entry.id}/reverse`, { row_version: posted.row_version,
        posting_date: '2026-11-10', reason: 'correction' }), params(entry.id))));
    expect(reversed.map(res => res.status).sort()).toEqual([201, 409]);
    expect(await savedJournal(env, entry.id)).toEqual(posted);
    const reversals = await env.admin.query(`SELECT id FROM app.journal_entry
      WHERE company_id=$1 AND reversal_of_id=$2`, [env.seed.companyAId, entry.id]);
    expect(reversals.rows).toHaveLength(1);
    const reversal = await savedJournal(env, reversals.rows[0].id);
    expect(reversal).toMatchObject({ status: 'POSTED', reversal_of_id: entry.id });
    expect(reversal.lines[0]).toMatchObject({ debit: '0', credit: '1100' });
    const zero = await ledger(request(env, 'GET',
      `ledger/general-ledger?account_id=${env.accounts.cashId}&from=2026-11-01&to=2026-11-30`));
    expect((await zero.json()).closing_balance).toBe('0');
  });

  it('rolls back an exception during confirmation without changing any ledger or side effect', async () => {
    const created = await POST(request(env, 'POST', 'journal-entries', journalBody(env)));
    const entry = await created.json();
    await env.admin.query(`CREATE FUNCTION app.w4_test_confirm_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.status='POSTED' THEN RAISE EXCEPTION 'injected confirmation failure'; END IF; RETURN NEW; END $$`);
    await env.admin.query(`CREATE TRIGGER w4_test_confirm_failure BEFORE UPDATE ON app.journal_entry
      FOR EACH ROW EXECUTE FUNCTION app.w4_test_confirm_failure()`);
    try {
      const before = await counts(env);
      const saved = await savedJournal(env, entry.id);
      expect((await confirm(request(env, 'POST', `journal-entries/${entry.id}/confirm`,
        { row_version: entry.row_version }), params(entry.id))).status).toBe(500);
      expect(await counts(env)).toEqual(before);
      expect(await savedJournal(env, entry.id)).toEqual(saved);
    } finally {
      await env.admin.query('DROP TRIGGER w4_test_confirm_failure ON app.journal_entry');
      await env.admin.query('DROP FUNCTION app.w4_test_confirm_failure()');
    }
  });
});
