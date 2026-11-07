import type { RouteContext } from '@/server/http/types';
import { calculatePayroll } from './calc';
import { loadPayroll } from './load';
import { conflict } from './access';
import { checked, formula, invalidInput, taxOptions, ZERO } from './schema';

export const snapshotJson = (value: unknown) => JSON.stringify(value,
  (_key, item: unknown) => typeof item === 'bigint' ? item.toString() : item);

export async function runPayroll(ctx: RouteContext, runId: string) {
  const loaded = await loadPayroll(ctx, runId);
  const { run, input, payDate, employees } = loaded;
  const calculations = employees.map((employee) => {
    const components = loaded.components.filter((component) => {
      const terms = formula.parse(component.formula);
      return (component.branch_id === null || component.branch_id === employee.branch_id)
        && (!terms.employee_id || terms.employee_id === employee.id);
    });
    const profiles = loaded.profiles.filter((profile) => profile.employee_id === employee.id);
    const attendance = loaded.attendance.filter((day) => day.employee_id === employee.id);
    if ([...profiles, ...attendance].some((row) => row.branch_id !== null && row.branch_id !== employee.branch_id)) {
      invalidInput();
    }
    for (const day of attendance) {
      if (!['APPROVED', 'CLOSED'].includes(day.status)
        || [day.worked_minutes, day.scheduled_minutes, day.overtime_minutes]
          .some((minutes) => !Number.isSafeInteger(minutes) || minutes < 0)
        || day.overtime_minutes > day.worked_minutes) invalidInput();
    }
    const tax = input.tax_options.find((row) => row.employee_id === employee.id)?.options ?? taxOptions.parse({});
    const calculation = calculatePayroll({ components, profiles, attendance, tax, payDate });
    return { employee, calculation, inputs: { components, profiles, attendance, tax, employee, payDate } };
  });
  let resultCount = 0;
  let lineCount = 0;
  const totals = { gross_krw: ZERO, deduction_krw: ZERO, net_krw: ZERO, employer_krw: ZERO };
  for (const { employee, calculation, inputs } of calculations) {
    const { client, companyId } = ctx;
    const created = await client.query<{ id: string }>(
      `INSERT INTO app.payroll_result
       (company_id, branch_id, tax_unit_id, payroll_run_id, employee_id,
        attribution_month, payment_date, taxable_total_krw, non_taxable_total_krw,
        gross_amount_krw, deduction_amount_krw, net_amount_krw, calculation_snapshot)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      [companyId, employee.branch_id, run.tax_unit_id, run.id, employee.id,
        `${run.period_start.slice(0, 7)}-01`, payDate, calculation.taxable.toString(),
        calculation.nonTaxable.toString(), calculation.gross.toString(),
        calculation.deductions.toString(), calculation.net.toString(),
        snapshotJson({ version: run.formula_version, ...calculation, inputs })]
    );
    resultCount += created.rowCount ?? 0;
    if (created.rowCount !== 1) conflict();
    for (const line of calculation.lines) {
      const inserted = await client.query(
        `INSERT INTO app.payroll_result_line
         (company_id, branch_id, tax_unit_id, payroll_result_id, pay_component_id,
          line_kind, amount_krw, basis_snapshot)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [companyId, employee.branch_id, run.tax_unit_id, created.rows[0].id,
          line.componentId, line.kind, line.amount.toString(),
          snapshotJson({ ...line.basis, code: line.code, direction: line.direction,
            version: run.formula_version, pay_date: payDate })]
      );
      if (inserted.rowCount !== 1) conflict();
      lineCount += inserted.rowCount;
    }
    totals.gross_krw = checked(totals.gross_krw + calculation.gross);
    totals.deduction_krw = checked(totals.deduction_krw + calculation.deductions);
    totals.net_krw = checked(totals.net_krw + calculation.net);
    totals.employer_krw = checked(totals.employer_krw + calculation.employerTotal);
  }
  const updated = await ctx.client.query(
    `UPDATE app.payroll_run SET status = 'CALCULATED'
     WHERE company_id = $1 AND id = $2 AND status = 'DRAFT'`, [ctx.companyId, run.id]
  );
  if (updated.rowCount !== 1) conflict();
  return {
    run_id: run.id, status: 'CALCULATED',
    rows_written: { payroll_run: updated.rowCount, payroll_result: resultCount,
      payroll_result_line: lineCount, total: updated.rowCount + resultCount + lineCount },
    totals: Object.fromEntries(Object.entries(totals).map(([key, amount]) => [key, amount.toString()])),
  };
}
