import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/engines/payroll/run/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { closePayroll, setupPayroll, type PayrollEnv } from './fixtures/pgr5_payroll_env';
import { seedPayroll } from './fixtures/pgr5_payroll_seed';

describe('PGR5 payroll enrollment, components and snapshots', () => {
  let env: PayrollEnv;
  beforeAll(async () => { env = await setupPayroll(); });
  afterAll(async () => { await closePayroll(env); });
  const run = (id: string) => POST(makeReq({ method: 'POST', url: '/api/v2/engines/payroll/run',
    token: env.token, companyId: env.seed.companyAId, body: { payroll_run_id: id } }));
  const result = async (id: string) => (await env.admin.query(
    `SELECT * FROM app.payroll_result WHERE payroll_run_id = $1`, [id]
  )).rows;

  it.each([
    ['5000000', '300000', '2026-03-01', 3, 2, '204920', '20490', '4579010'],
    ['10000000', '0', '2026-07-01', 1, 0, '1507400', '150740', '7532110'],
  ])('persists additional legacy parity for %s taxable base and %s meals',
    async (base, meals, payment_date, dependents, children, incomeTax, localTax, net) => {
      const seeded = await seedPayroll(env, { base, meals });
      await env.admin.query(`UPDATE app.payroll_run SET input_snapshot = $2 WHERE id = $1`,
      [seeded.run, JSON.stringify({ employee_ids: [seeded.employee], payment_date,
        tax_options: [{ employee_id: seeded.employee, options: { dependents, children } }] })]);
      expect((await run(seeded.run)).status).toBe(200);
      const [row] = await result(seeded.run);
      expect(row.calculation_snapshot.tax).toEqual({ incomeTax, localTax });
      expect(row.net_amount_krw).toBe(net);
      expect(row.payment_date).toBeInstanceOf(Date);
      expect(row.calculation_snapshot.insurance.verified).toBe(false);
    });

  it('uses each enrollment base and an explicit industrial rate for employer-only premiums', async () => {
    const seeded = await seedPayroll(env);
    await env.admin.query(`UPDATE app.insurance_profile SET monthly_compensation_krw = 1000000
      WHERE employee_id = $1 AND insurance_type = 'HEALTH'`, [seeded.employee]);
    await env.admin.query(`INSERT INTO app.insurance_profile
      (company_id, branch_id, employee_id, insurance_type, acquired_on, industrial_rate_ppm)
      VALUES ($1, $2, $3, 'INDUSTRIAL', '2025-01-01', 15000)`,
    [seeded.company, seeded.branch, seeded.employee]);
    expect((await run(seeded.run)).status).toBe(200);
    const [row] = await result(seeded.run);
    expect(row.calculation_snapshot.insurance.worker).toEqual({
      pension: '142500', health: '35950', longTermCare: '4720', employment: '27000',
    });
    expect(row.calculation_snapshot.insurance.employer.industrial).toBe('45000');
    expect(row.calculation_snapshot.employerTotal).toBe('262670');
    expect(row.deduction_amount_krw).toBe('291950');
    const industrial = await env.admin.query(`SELECT amount_krw, line_kind FROM app.payroll_result_line
      WHERE payroll_result_id = $1 AND basis_snapshot->>'code' = 'industrial'`, [row.id]);
    expect(industrial.rows).toEqual([{ amount_krw: '45000', line_kind: 'EMPLOYER' }]);
  });

  it('rejects duplicate active enrollment and missing industry rates without partial results', async () => {
    for (const type of ['PENSION', 'INDUSTRIAL']) {
      const seeded = await seedPayroll(env);
      await env.admin.query(`INSERT INTO app.insurance_profile
        (company_id, branch_id, employee_id, insurance_type, acquired_on)
        VALUES ($1, $2, $3, $4, '2025-02-01')`,
      [seeded.company, seeded.branch, seeded.employee, type]);
      expect((await run(seeded.run)).status).toBe(400);
      expect(await result(seeded.run)).toEqual([]);
    }
  });

  it('uses only effective components and enrollment at the period end', async () => {
    const seeded = await seedPayroll(env);
    await env.admin.query(`UPDATE app.insurance_profile SET lost_on = '2026-02-28'
      WHERE employee_id = $1 AND insurance_type = 'PENSION'`, [seeded.employee]);
    await env.admin.query(`UPDATE app.insurance_profile SET acquired_on = '2026-03-01'
      WHERE employee_id = $1 AND insurance_type = 'HEALTH'`, [seeded.employee]);
    await env.admin.query(`UPDATE app.pay_component SET valid_to = '2026-02-27' WHERE id = $1`, [seeded.meals]);
    expect((await run(seeded.run)).status).toBe(200);
    const [row] = await result(seeded.run);
    expect(row.gross_amount_krw).toBe('3000000');
    expect(row.calculation_snapshot.insurance.worker).toEqual({
      pension: '0', health: '0', longTermCare: '0', employment: '27000',
    });
  });

  it('calculates all selected employees atomically and isolates employee-specific formulas', async () => {
    const first = await seedPayroll(env);
    const second = await seedPayroll(env, { base: '0', meals: '0', profiles: false });
    await env.admin.query(`UPDATE app.payroll_run SET input_snapshot = $2 WHERE id = $1`,
    [first.run, JSON.stringify({ employee_ids: [first.employee, second.employee] })]);
    expect((await run(first.run)).status).toBe(200);
    const rows = await result(first.run);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.employee_id === first.employee).net_amount_krw).toBe('2826700');
    expect(rows.find((row) => row.employee_id === second.employee).net_amount_krw).toBe('0');
    expect(await result(second.run)).toEqual([]);
  });

  it('fails the entire run when a later employee input is invalid', async () => {
    const first = await seedPayroll(env);
    const second = await seedPayroll(env, { base: '-1' });
    await env.admin.query(`UPDATE app.payroll_run SET input_snapshot = $2 WHERE id = $1`,
    [first.run, JSON.stringify({ employee_ids: [first.employee, second.employee] })]);
    expect((await run(first.run)).status).toBe(400);
    expect(await result(first.run)).toEqual([]);
    expect((await env.admin.query(`SELECT status FROM app.payroll_run WHERE id = $1`, [first.run]))
      .rows[0].status).toBe('DRAFT');
  });
});
