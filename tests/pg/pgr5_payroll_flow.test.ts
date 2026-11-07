import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/payroll/run/route';
import { GET } from '../../src/app/api/v2/engines/payroll/[id]/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { setupPayroll, closePayroll, type PayrollEnv } from './fixtures/pgr5_payroll_env';
import { seedPayroll } from './fixtures/pgr5_payroll_seed';

describe('PGR5 payroll persisted calculations', () => {
  let env: PayrollEnv;
  beforeAll(async () => { env = await setupPayroll(); });
  afterAll(async () => { await closePayroll(env); });
  const run = (id: string, key = randomUUID(), token?: string, body?: unknown) => POST(makeReq({
    method: 'POST', url: '/api/v2/engines/payroll/run', token: token ?? env.token,
    companyId: env.seed.companyAId, idemKey: key, body: body ?? { payroll_run_id: id },
  }));

  it('persists parity values, itemized employee and employer premiums and one atomic summary', async () => {
    const seeded = await seedPayroll(env);
    const key = randomUUID();
    const response = await run(seeded.run, key);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      run_id: seeded.run, status: 'CALCULATED',
      rows_written: { payroll_run: 1, payroll_result: 1, payroll_result_line: 12, total: 14 },
      totals: { gross_krw: '3200000', deduction_krw: '373300', net_krw: '2826700', employer_krw: '299020' },
    });
    const result = (await env.admin.query(`SELECT * FROM app.payroll_result WHERE payroll_run_id = $1`, [seeded.run])).rows[0];
    expect(result).toMatchObject({
      employee_id: seeded.employee, taxable_total_krw: '3000000', non_taxable_total_krw: '200000',
      gross_amount_krw: '3200000', deduction_amount_krw: '373300', net_amount_krw: '2826700',
    });
    expect(result.calculation_snapshot.tax).toEqual({ incomeTax: '74350', localTax: '7430' });
    expect(result.calculation_snapshot.insurance.worker.pension).toBe('142500');
    const lines = (await env.admin.query(`SELECT * FROM app.payroll_result_line WHERE payroll_result_id = $1`, [result.id])).rows;
    expect(lines).toHaveLength(12);
    expect(lines.find((line) => line.basis_snapshot.code === 'incomeTax').amount_krw).toBe('74350');
    expect(lines.filter((line) => line.line_kind === 'EMPLOYER')).toHaveLength(4);
    expect(result.calculation_snapshot.inputs.components).toHaveLength(2);
    const replay = await run(seeded.run, key);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(body);
    expect((await env.admin.query(`SELECT count(*) FROM app.payroll_result WHERE payroll_run_id = $1`, [seeded.run])).rows[0].count).toBe('1');
    const audit = await env.admin.query(`SELECT count(*) FROM app.audit_event WHERE resource_id = $1 AND resource_type = 'payroll_result'`, [result.id]);
    expect(audit.rows[0].count).toBe('1');
  });

  it('reads only explicit public fields and KST date strings', async () => {
    const seeded = await seedPayroll(env);
    expect((await run(seeded.run)).status).toBe(200);
    const response = await GET(makeReq({ method: 'GET', url: `/api/v2/engines/payroll/${seeded.run}`,
      token: env.token, companyId: env.seed.companyAId }), { params: Promise.resolve({ id: seeded.run }) });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.run.period_start).toBe('2026-02-01');
    expect(data.results[0].attribution_month).toBe('2026-02-01');
    expect(data.results[0].payment_date).toBe('2026-02-28');
    expect(JSON.stringify(data)).not.toMatch(/calculation_snapshot|input_snapshot|encrypted_bank_account|resident|name|basis_snapshot/);
    expect(data.lines).toHaveLength(12);
  });

  it('rejects an unprivileged active member and leaves business and idempotency writes at zero', async () => {
    const seeded = await seedPayroll(env);
    const key = randomUUID();
    expect((await run(seeded.run, key, env.noPermToken)).status).toBe(403);
    expect((await env.admin.query(`SELECT count(*) FROM app.payroll_result WHERE payroll_run_id = $1`, [seeded.run])).rows[0].count).toBe('0');
    expect((await env.admin.query(`SELECT count(*) FROM app.outbox_event WHERE dedupe_key = $1`, [key])).rows[0].count).toBe('0');
  });

  it('requires idempotency and rejects malformed body without exposing raw errors', async () => {
    const request = makeReq({ method: 'POST', url: '/api/v2/engines/payroll/run', token: env.token,
      companyId: env.seed.companyAId, body: {} });
    request.headers.delete('idempotency-key');
    expect((await POST(request)).status).toBe(400);
    for (const body of [{}, { payroll_run_id: null }, { payroll_run_id: ' ' }, { payroll_run_id: randomUUID(), extra: 1 }]) {
      const response = await run('', randomUUID(), undefined, body);
      expect(response.status).toBe(400);
      expect(JSON.stringify(await response.json())).not.toMatch(/SELECT|INSERT|stack|postgres/);
    }
  });
});
