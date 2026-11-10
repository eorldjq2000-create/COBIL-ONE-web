import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST, GET } from '../../src/app/api/v2/journal-entries/route';
import { GET as ledger } from '../../src/app/api/v2/ledger/general-ledger/route';
import { counts, createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';
import { journalBody, savedJournal } from './fixtures/w4_f_seed';

describe('W4 F manual journal HTTP + PostgreSQL', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });

  it('creates a DRAFT header and all three lines with server totals and number', async () => {
    expect(POST).toBeTypeOf('function');
    const res = await POST(request(env, 'POST', 'journal-entries', journalBody(env)));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ status: 'DRAFT', total_debit: '1100', total_credit: '1100' });
    expect(body.document_no).toBeTruthy();
    const saved = await savedJournal(env, body.id);
    expect(saved.status).toBe('DRAFT');
    expect(saved.lines).toHaveLength(3);
    const list = await GET(request(env, 'GET', 'journal-entries'));
    expect(list.status).toBe(200);
    expect((await list.json()).items.find((entry: { id: string }) => entry.id === body.id).lines).toHaveLength(3);
    const ledgerReq = request(env, 'GET', `ledger/general-ledger?account_id=${env.accounts.cashId}&from=2026-11-01&to=2026-11-30`);
    const result = await ledger(ledgerReq);
    expect(result.status).toBe(200);
    expect((await result.json()).rows).toHaveLength(0);
  });

  it.each(['empty', 'unbalanced', 'both', 'zero', 'negative', 'overflow', 'foreign', 'expired', 'unknown', 'not-yet-valid'])
  ('rejects %s without header, line, or successful idempotency record', async (variant) => {
    expect(POST).toBeTypeOf('function');
    const body = journalBody(env);
    if (variant === 'empty') body.lines = [];
    if (variant === 'unbalanced') body.lines[2].base_credit_amount = '99';
    if (variant === 'both') body.lines[0].base_credit_amount = '1';
    if (variant === 'zero') body.lines[0].base_debit_amount = '0';
    if (variant === 'negative') body.lines[0].base_debit_amount = '-1100';
    if (variant === 'overflow') body.lines[0].base_debit_amount = '9223372036854775808';
    if (variant === 'foreign') body.lines[0].account_id = env.accounts.bCashId;
    if (variant === 'expired') await env.admin.query('UPDATE app.account SET valid_to=$1 WHERE id=$2',
      ['2026-11-01', env.accounts.cashId]);
    let origValidFrom: unknown = null;
    if (variant === 'not-yet-valid') {
      const orig = await env.admin.query('SELECT valid_from FROM app.account WHERE id=$1', [env.accounts.cashId]);
      origValidFrom = orig.rows[0].valid_from;
      const postingDate = (body as any).header?.posting_date ?? (body as any).posting_date;
      await env.admin.query('UPDATE app.account SET valid_from=($1::date + 1) WHERE id=$2',
        [postingDate, env.accounts.cashId]);
    }
    const input = variant === 'unknown' ? { ...body, company_id: env.seed.companyBId } : body;
    const before = await counts(env);
    const res = await POST(request(env, 'POST', 'journal-entries', input));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await counts(env)).toEqual(before);
    if (variant === 'expired') await env.admin.query('UPDATE app.account SET valid_to=NULL WHERE id=$1',
      [env.accounts.cashId]);
    if (variant === 'not-yet-valid') await env.admin.query('UPDATE app.account SET valid_from=$1 WHERE id=$2',
      [origValidFrom, env.accounts.cashId]);
  });

  it('authenticates and authorizes before a write', async () => {
    expect(POST).toBeTypeOf('function');
    const noAuth = request(env, 'POST', 'journal-entries', journalBody(env));
    noAuth.headers.delete('authorization');
    expect((await POST(noAuth)).status).toBe(401);
    expect((await POST(request(env, 'POST', 'journal-entries', journalBody(env), undefined, env.tokenNoPerm))).status).toBe(403);
  });
});
