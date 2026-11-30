import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { runPayroll } from '@/server/engines/payroll/run';
import { requirePayrollPermission, conflict, missingRun } from '@/server/engines/payroll/access';
import { tryCreatePayrollJournal } from '@/server/finance/autoFlowJournals';
import { todayKst } from '@/server/time/kstDate';
import { assertContext, dependencyUnavailable, lockAttendance, rowVersion, text, uuid } from './schema';

const run = { payroll_run_id: uuid, row_version: rowVersion };
export const payrollActionsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('calculate'), ...run }).strict(),
  z.object({ action: z.literal('review'), ...run }).strict(),
  z.object({ action: z.literal('finalize'), ...run, approval_instance_id: uuid }).strict(),
  z.object({ action: z.literal('pay'), ...run, approval_instance_id: uuid }).strict(),
  z.object({ action: z.literal('correct'), ...run, reason: text(500) }).strict(),
]);

export async function actOnPayroll(ctx: RouteContext<z.infer<typeof payrollActionsSchema>>) {
  assertContext(ctx);
  const { client, companyId, input } = ctx;
  await lockAttendance(client, companyId);
  const result = await client.query(`SELECT id,branch_id,status,row_version,period_start::text,period_end::text
    FROM app.payroll_run WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
    AND ($3::uuid IS NULL OR branch_id=$3) FOR UPDATE`,
  [companyId, input.payroll_run_id, ctx.branchId ?? null]);
  const current = result.rows[0];
  if (!current) missingRun();
  await requirePayrollPermission(client, 'approve', current.branch_id);
  if (current.row_version !== input.row_version) conflict();
  await client.query('LOCK TABLE app.module_closing_lock IN SHARE MODE');
  const closed = await client.query(`SELECT id FROM app.module_closing_lock WHERE company_id=$1
    AND module_type IN ('PAYROLL','ACCOUNTING') AND is_locked AND cancelled_at IS NULL
    AND lock_year_month BETWEEN date_trunc('month',$2::date)::date AND date_trunc('month',$3::date)::date`,
  [companyId, current.period_start, current.period_end]);
  if (closed.rowCount) conflict();
  if (input.action === 'calculate') return runPayroll(ctx, current.id);
  const expected = { review: 'CALCULATED', finalize: 'REVIEWED', pay: 'FINALIZED', correct: 'PAID' };
  if (current.status !== expected[input.action]) conflict();
  if (input.action === 'finalize' || input.action === 'pay') {
    const approval = await client.query(`SELECT id FROM app.approval_instance WHERE company_id=$1 AND id=$2
      AND document_id=$3 AND document_type='PAY' AND status='APPROVED' AND cancelled_at IS NULL FOR SHARE`,
    [companyId, input.approval_instance_id, current.id]);
    if (approval.rowCount !== 1) throw new HttpError(409, 'PAYROLL_APPROVAL_REQUIRED', 'Approval is required');
    const sums = (await client.query<{ gross: string; deduction: string; net: string }>(
      `SELECT COALESCE(SUM(gross_amount_krw),0)::bigint AS gross,
              COALESCE(SUM(deduction_amount_krw),0)::bigint AS deduction,
              COALESCE(SUM(net_amount_krw),0)::bigint AS net
       FROM app.payroll_result WHERE company_id=$1 AND payroll_run_id=$2 AND cancelled_at IS NULL`,
      [companyId, current.id],
    )).rows[0];
    const journalEntry = await tryCreatePayrollJournal({
      client, companyId, branchId: current.branch_id, memberId: ctx.memberId,
      runId: current.id, phase: input.action,
      gross: Number(sums?.gross || 0), deduction: Number(sums?.deduction || 0), net: Number(sums?.net || 0),
      postingDate: todayKst(), idempotencyKey: ctx.idempotencyKey,
    });
    const nextStatus = input.action === 'finalize' ? 'FINALIZED' : 'PAID';
    const done = await client.query(`UPDATE app.payroll_run SET status=$3, updated_by=$4
      WHERE company_id=$1 AND id=$2 RETURNING id, row_version, status`, [companyId, current.id, nextStatus, ctx.memberId]);
    return { ...done.rows[0], ...(journalEntry ? { journal_entry: journalEntry } : {}) };
  }
  if (input.action === 'correct') dependencyUnavailable('PAYROLL_REVERSAL');
  const updated = await client.query(`UPDATE app.payroll_run SET status='REVIEWED',updated_by=$3
    WHERE company_id=$1 AND id=$2 RETURNING id,row_version,status`, [companyId, current.id, ctx.memberId]);
  return updated.rows[0];
}
