import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/journal-entries/route';
import { PATCH } from '../../src/app/api/v2/journal-entries/[id]/route';
import { POST as confirm } from '../../src/app/api/v2/journal-entries/[id]/confirm/route';
import { GET as statementsGet } from '../../src/app/api/v2/finance/statements/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const KPI = 'finance/statements?type=KPI&from=2026-01-01&to=2026-12-31';

async function kpi(env: FinanceEnv) {
  const res = await statementsGet(request(env, 'GET', KPI));
  expect(res.status).toBe(200);
  const body = await res.json();
  const debit = body.branch_kpi.reduce((s: bigint, r: { debit: string }) => s + BigInt(r.debit), BigInt(0));
  const credit = body.branch_kpi.reduce((s: bigint, r: { credit: string }) => s + BigInt(r.credit), BigInt(0));
  return { cash: BigInt(body.cash_kpi.balance), revenue: BigInt(body.pl_kpi.revenue), debit, credit };
}

function lines(env: FinanceEnv, kept: string, dropped?: string) {
  const base = [
    { account_id: env.accounts.cashId, base_debit_amount: kept, base_credit_amount: '0' },
    { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: kept },
  ];
  if (!dropped) return base;
  return [...base,
    { account_id: env.accounts.cashId, base_debit_amount: dropped, base_credit_amount: '0' },
    { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: dropped }];
}

describe('KPI 는 재작성으로 취소된 분개 줄을 세지 않는다 (PGR116)', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });

  it('4줄 초안을 2줄로 다시 쓰고 확정하면 KPI 는 남은 2줄만 더한다', async () => {
    const before = await kpi(env);
    const header = { posting_date: '2026-11-10', description: 'PGR116 재작성' };
    const created = await POST(request(env, 'POST', 'journal-entries', { header, lines: lines(env, '300', '700') }));
    expect(created.status).toBe(201);
    const entry = await created.json();
    const patched = await PATCH(request(env, 'PATCH', `journal-entries/${entry.id}`,
      { header, lines: lines(env, '300'), row_version: entry.row_version }), params(entry.id));
    expect(patched.status).toBe(200);
    const replaced = await patched.json();
    const cancelled = await env.admin.query(`SELECT count(*)::int AS n FROM app.journal_line
      WHERE company_id=$1 AND journal_entry_id=$2 AND cancelled_at IS NOT NULL`, [env.seed.companyAId, entry.id]);
    expect(cancelled.rows[0].n).toBe(2);
    const confirmed = await confirm(request(env, 'POST', `journal-entries/${entry.id}/confirm`,
      { row_version: replaced.row_version }), params(entry.id));
    expect(confirmed.status).toBe(200);

    const after = await kpi(env);
    expect(after.cash - before.cash).toBe(BigInt(300));
    expect(after.revenue - before.revenue).toBe(BigInt(300));
    expect(after.debit - before.debit).toBe(BigInt(300));
    expect(after.credit - before.credit).toBe(BigInt(300));
  });
});
