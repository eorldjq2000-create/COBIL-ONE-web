import type { RouteContext } from '@/server/http/types';
import { missingRun, requirePayrollPermission } from './access';
import { assertContext } from '@/server/hr/w4/schema';

export async function readPayroll(ctx: RouteContext, id: string) {
  assertContext(ctx);
  const { client, companyId, branchId } = ctx;
  // One statement keeps the run, results and lines in the same MVCC snapshot.
  const result = await client.query(
    `SELECT r.id, r.branch_id, r.document_no, r.status,
       r.period_start::text, r.period_end::text, r.formula_version,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
         'id', p.id, 'employee_id', p.employee_id,
         'attribution_month', p.attribution_month::text, 'payment_date', p.payment_date::text,
         'taxable_total_krw', p.taxable_total_krw::text,
         'non_taxable_total_krw', p.non_taxable_total_krw::text,
         'gross_amount_krw', p.gross_amount_krw::text,
         'deduction_amount_krw', p.deduction_amount_krw::text,
         'net_amount_krw', p.net_amount_krw::text) ORDER BY p.id)
         FROM app.payroll_result p WHERE p.company_id = r.company_id AND p.payroll_run_id = r.id), '[]'::jsonb) AS results,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
         'id', l.id, 'payroll_result_id', l.payroll_result_id,
         'pay_component_id', l.pay_component_id, 'line_kind', l.line_kind,
         'code', l.basis_snapshot->>'code', 'direction', l.basis_snapshot->>'direction',
         'amount_krw', l.amount_krw::text) ORDER BY l.id)
         FROM app.payroll_result_line l JOIN app.payroll_result p
           ON p.company_id = l.company_id AND p.id = l.payroll_result_id
         WHERE p.company_id = r.company_id AND p.payroll_run_id = r.id), '[]'::jsonb) AS lines
     FROM app.payroll_run r WHERE r.company_id = $1 AND r.id = $2
       AND ($3::uuid IS NULL OR r.branch_id = $3)`, [companyId, id, branchId ?? null]
  );
  const row = result.rows[0];
  if (!row) missingRun();
  await requirePayrollPermission(client, 'read', row.branch_id);
  const { results, lines, ...run } = row;
  return { run, results, lines };
}
