import { z } from 'zod';
import Big from 'big.js';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { assertContext, lockAttendance, requirePermission, rowVersion, text, uuid } from './schema';
import { requireEmployee } from './employee';

const items = z.array(z.object({
  code: text(50), weight_bps: z.number().int().min(1).max(10000),
  score: z.string().regex(/^(?:\d{1,2}(?:\.\d{1,2})?|100(?:\.0{1,2})?)$/),
}).strict()).min(1).max(100).refine(rows => new Set(rows.map(row => row.code)).size === rows.length &&
  rows.reduce((sum, row) => sum + row.weight_bps, 0) === 10000);
export const evaluationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), cycle_id: uuid, employee_id: uuid, items }).strict(),
  z.object({ action: z.literal('submit'), id: uuid, row_version: rowVersion }).strict(),
  z.object({ action: z.literal('finalize'), id: uuid, row_version: rowVersion }).strict(),
]);

export async function saveEvaluation(ctx: RouteContext<z.infer<typeof evaluationSchema>>) {
  assertContext(ctx);
  const { client, companyId, memberId, input } = ctx;
  const branch = ctx.branchId ?? null;
  await lockAttendance(client, companyId);
  if (input.action === 'create') {
    const employee = await requireEmployee(client, companyId, branch, input.employee_id);
    await requirePermission(client, 'create', 'evaluation', employee.branch_id);
    const cycle = await client.query(`SELECT id FROM app.evaluation_cycle WHERE company_id=$1 AND id=$2
      AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR SHARE`,
    [companyId, input.cycle_id, employee.branch_id]);
    if (!cycle.rowCount) throw new HttpError(404, 'EVALUATION_CYCLE_NOT_FOUND', 'Cycle not found');
    const score = input.items.reduce((sum, row) => sum.plus(new Big(row.score).times(row.weight_bps)), new Big(0))
      .div(10000).toFixed(2);
    const result = await client.query(`INSERT INTO app.evaluation
      (company_id,branch_id,cycle_id,employee_id,evaluator_id,score,result_snapshot,status,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,'DRAFT',$5,$5) RETURNING id,row_version,status`,
    [companyId, employee.branch_id, input.cycle_id, input.employee_id, memberId, score, JSON.stringify({ items: input.items })]);
    return result.rows[0];
  }
  const result = await client.query(`SELECT id,branch_id,row_version,status,evaluator_id FROM app.evaluation
    WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR UPDATE`,
  [companyId, input.id, branch]);
  const evaluation = result.rows[0];
  if (!evaluation) throw new HttpError(404, 'EVALUATION_NOT_FOUND', 'Evaluation not found');
  await requirePermission(client, input.action === 'finalize' ? 'approve' : 'update', 'evaluation', evaluation.branch_id);
  if (evaluation.row_version !== input.row_version) throw new HttpError(409, 'ROW_VERSION_CONFLICT', 'Stale row version');
  if (input.action === 'submit' && (evaluation.status !== 'DRAFT' || evaluation.evaluator_id !== memberId) ||
    input.action === 'finalize' && evaluation.status !== 'IN_REVIEW') throw new HttpError(409, 'EVALUATION_STATE', 'Invalid evaluation state');
  const updated = await client.query(`UPDATE app.evaluation SET status=$3,updated_by=$4
    WHERE company_id=$1 AND id=$2 RETURNING id,row_version,status`,
  [companyId, input.id, input.action === 'submit' ? 'IN_REVIEW' : 'FINALIZED', memberId]);
  return updated.rows[0];
}
