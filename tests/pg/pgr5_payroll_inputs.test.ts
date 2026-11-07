import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/engines/payroll/run/route';
import { GET } from '../../src/app/api/v2/engines/payroll/[id]/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { closePayroll, setupPayroll, type PayrollEnv } from './fixtures/pgr5_payroll_env';
import { seedPayroll } from './fixtures/pgr5_payroll_seed';

describe('PGR5 payroll input and period boundaries', () => {
  let env: PayrollEnv;
  beforeAll(async () => { env = await setupPayroll(); });
  afterAll(async () => { await closePayroll(env); });
  const run = (id: string) => POST(makeReq({ method: 'POST', url: '/api/v2/engines/payroll/run',
    token: env.token, companyId: env.seed.companyAId, body: { payroll_run_id: id } }));
  const results = async (id: string) => (await env.admin.query(
    `SELECT * FROM app.payroll_result WHERE payroll_run_id = $1`, [id]
  )).rows;

  it.each([{}, { employee_ids: [] }, { employee_ids: null }, { employee_ids: [' '] }])(
    'rejects an empty or malformed employee selection %j without writes', async (snapshot) => {
      const seeded = await seedPayroll(env, { snapshot });
      expect((await run(seeded.run)).status).toBe(400);
      expect(await results(seeded.run)).toEqual([]);
    });

  it.each([
    ['2026-02-28', '2026-02-01'], ['2026-02-28', '2026-03-01'],
    ['2026-12-31', '2027-01-01'],
  ])('rejects unsupported periods %s through %s without writes', async (start, end) => {
    const seeded = await seedPayroll(env, { start, end });
    expect((await run(seeded.run)).status).toBe(400);
    expect(await results(seeded.run)).toEqual([]);
  });

  it.each(['-1', '9223372036854775808', '1.5', '1%2C000', ' '])(
    'rejects an invalid stored component amount %s', async (base) => {
      const seeded = await seedPayroll(env, { base });
      expect((await run(seeded.run)).status).toBe(400);
      expect(await results(seeded.run)).toEqual([]);
    });

  it('persists zero wages and the exact bigint maximum without Number rounding', async () => {
    for (const base of ['0', '9223372036854775807']) {
      const seeded = await seedPayroll(env, { base, meals: '0', profiles: false });
      expect((await run(seeded.run)).status).toBe(200);
      const [row] = await results(seeded.run);
      expect(row.gross_amount_krw).toBe(base);
      expect(BigInt(row.net_amount_krw) + BigInt(row.deduction_amount_krw)).toBe(BigInt(base));
    }
    const overflow = await seedPayroll(env, { base: '9223372036854775807', meals: '1', profiles: false });
    expect((await run(overflow.run)).status).toBe(400);
    expect(await results(overflow.run)).toEqual([]);
  });

  it('uses canonical UUID identity for stored selections, formulas and tax options', async () => {
    const seeded = await seedPayroll(env);
    await env.admin.query(`UPDATE app.pay_component SET formula = jsonb_set(formula,
      '{employee_id}', to_jsonb($2::text)) WHERE id IN ($1::uuid, $3::uuid)`,
    [seeded.base, seeded.employee.toUpperCase(), seeded.meals]);
    await env.admin.query(`UPDATE app.payroll_run SET input_snapshot = $2 WHERE id = $1`,
    [seeded.run, JSON.stringify({ employee_ids: [seeded.employee.toUpperCase()],
      tax_options: [{ employee_id: seeded.employee, options: { rate: 80 } }] })]);
    expect((await run(seeded.run)).status).toBe(200);
    const [row] = await results(seeded.run);
    expect(row.employee_id).toBe(seeded.employee);
    expect(row.calculation_snapshot.tax.incomeTax).toBe('59480');
  });

  it('calculates hourly pay only from approved attendance inside the inclusive period', async () => {
    const seeded = await seedPayroll(env, { profiles: false, meals: '0',
      formula: { kind: 'WORKED_MINUTES', amount_krw: '10001' } });
    for (const [date, minutes] of [['2026-01-31', 600], ['2026-02-01', 61],
      ['2026-02-28', 61], ['2026-03-01', 600]] as const) {
      await env.admin.query(`INSERT INTO app.attendance_day
        (company_id, branch_id, employee_id, work_date, worked_minutes, status)
        VALUES ($1, $2, $3, $4, $5, 'APPROVED')`,
      [seeded.company, seeded.branch, seeded.employee, date, minutes]);
    }
    expect((await run(seeded.run)).status).toBe(200);
    const [row] = await results(seeded.run);
    expect(row.gross_amount_krw).toBe('20335');
    expect(row.calculation_snapshot.inputs.attendance).toHaveLength(2);
  });

  it.each(['OPEN', 'REJECTED'])('rejects %s attendance and missing hourly inputs', async (status) => {
    const seeded = await seedPayroll(env, { profiles: false,
      formula: { kind: 'OVERTIME_MINUTES', amount_krw: '10000' } });
    expect((await run(seeded.run)).status).toBe(400);
    await env.admin.query(`INSERT INTO app.attendance_day
      (company_id, branch_id, employee_id, work_date, worked_minutes, overtime_minutes, status)
      VALUES ($1, $2, $3, '2026-02-01', 120, 60, $4)`,
    [seeded.company, seeded.branch, seeded.employee, status]);
    expect((await run(seeded.run)).status).toBe(400);
    expect(await results(seeded.run)).toEqual([]);
  });

  it('rejects malformed and unknown run IDs through the authenticated GET handler', async () => {
    for (const id of [' ', 'not-a-uuid', '00000000-0000-4000-8000-000000000001']) {
      const response = await GET(makeReq({ method: 'GET', url: '/api/v2/engines/payroll/invalid',
        token: env.token, companyId: env.seed.companyAId }), { params: Promise.resolve({ id }) });
      expect(response.status).toBe(id.startsWith('0000') ? 404 : 400);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    }
  });
});
