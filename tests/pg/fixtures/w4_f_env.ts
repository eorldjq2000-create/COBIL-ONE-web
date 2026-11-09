import crypto from 'node:crypto';
import { createLedgerEnv, destroyLedgerEnv, type LedgerEnv } from './pgr7_ledger_env';
import { makeReq } from './pgr3_0_fixture';

export type FinanceEnv = LedgerEnv;

export async function createFinanceEnv() {
  const env = await createLedgerEnv();
  await env.admin.query('UPDATE app.account SET valid_from=$1 WHERE company_id=$2',
    ['2020-01-01', env.seed.companyAId]);
  return env;
}

export const destroyFinanceEnv = destroyLedgerEnv;

export function request(env: FinanceEnv, method: string, path: string, body?: unknown,
  key = crypto.randomUUID(), token = env.tokenA, branch?: string) {
  const req = makeReq({ method, url: `/api/v2/${path}`, body, token,
    companyId: env.seed.companyAId, idemKey: key });
  if (branch) req.headers.set('x-branch-id', branch);
  return req;
}

export async function counts(env: FinanceEnv) {
  const result = await env.admin.query(`SELECT
    (SELECT count(*) FROM app.journal_entry WHERE company_id=$1)::int AS entries,
    (SELECT count(*) FROM app.journal_line WHERE company_id=$1)::int AS lines,
    (SELECT count(*) FROM app.outbox_event WHERE company_id=$1 AND topic='idempotency')::int AS keys,
    (SELECT count(*) FROM app.audit_event WHERE company_id=$1)::int AS audits,
    (SELECT count(*) FROM app.realtime_signal WHERE company_id=$1)::int AS signals`,
  [env.seed.companyAId]);
  return result.rows[0];
}
