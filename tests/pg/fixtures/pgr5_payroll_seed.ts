import { randomUUID } from 'node:crypto';
import type { PayrollEnv } from './pgr5_payroll_env';

export async function seedPayroll(env: PayrollEnv, options: {
  base?: string; meals?: string; start?: string; end?: string;
  company?: string; branch?: string | null; profiles?: boolean;
  snapshot?: unknown; formula?: Record<string, unknown>;
} = {}) {
  const { admin, seed } = env;
  const company = options.company ?? seed.companyAId;
  const branch = options.branch === undefined ? seed.branchAId : options.branch;
  const employee = randomUUID();
  const run = randomUUID();
  const base = randomUUID();
  const meals = randomUUID();
  const start = options.start ?? '2026-02-01';
  const end = options.end ?? '2026-02-28';
  await admin.query(
    `INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status)
     VALUES ($1::uuid, $2, $3, $1::uuid::text, 'Synthetic payroll employee', '2025-01-01', 'ACTIVE')`,
    [employee, company, branch]
  );
  for (const [id, code, amount, taxable] of [
    [base, 'BASE', options.base ?? '3000000', true],
    [meals, 'MEALS', options.meals ?? '200000', false],
  ] as const) {
    const formula = id === base && options.formula !== undefined ? options.formula
      : { kind: 'FIXED', amount_krw: amount, employee_id: employee,
        ...(code === 'MEALS' ? { tax_category: 'MEALS' } : {}) };
    await admin.query(
      `INSERT INTO app.pay_component
       (id, company_id, branch_id, code, name, component_type, taxable, formula, valid_from)
       VALUES ($1, $2, $3, $4, $4, 'EARNING', $5, $6, '2026-01-01')`,
      [id, company, branch, `${code}_${employee}`, taxable, JSON.stringify({ ...formula, employee_id: employee })]
    );
  }
  if (options.profiles !== false) {
    for (const type of ['PENSION', 'HEALTH', 'EMPLOYMENT']) {
      await admin.query(
        `INSERT INTO app.insurance_profile (company_id, branch_id, employee_id, insurance_type, acquired_on)
         VALUES ($1, $2, $3, $4, '2025-01-01')`, [company, branch, employee, type]
      );
    }
  }
  await admin.query(
    `INSERT INTO app.payroll_run
     (id, company_id, branch_id, document_no, period_start, period_end, formula_version, input_snapshot)
     VALUES ($1::uuid, $2, $3, $1::uuid::text, $4, $5, 'payroll-2026-v1', $6)`,
    [run, company, branch, start, end, JSON.stringify(options.snapshot ?? { employee_ids: [employee] })]
  );
  return { run, employee, base, meals, company, branch };
}
