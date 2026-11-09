import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { assertContext, dependencyUnavailable, lockAttendance, requirePermission, rowVersion, text, uuid } from './schema';

const versioned = { id: uuid, row_version: rowVersion };
const targetKind = z.enum(['filing', 'year-end']);

export const withholdingActionsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('batch'), kind: targetKind, year_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), tax_year: z.number().int().min(2020).max(2035).optional() }).strict(),
  z.object({ action: z.literal('deduction-proof'), year_end_id: uuid, employee_id: uuid, proof_type: text(50), file_id: uuid }).strict(),
  z.object({ action: z.literal('generate'), kind: targetKind, ...versioned }).strict(),
  z.object({ action: z.literal('confirm'), kind: targetKind, ...versioned, file_id: uuid }).strict(),
  z.object({ action: z.literal('submit'), kind: targetKind, ...versioned }).strict(),
  z.object({ action: z.literal('reconcile'), kind: targetKind, ...versioned, receipt_file_id: uuid }).strict(),
  z.object({ action: z.literal('cancel'), kind: targetKind, ...versioned, reason: text(500) }).strict(),
]);

export async function actOnWithholding(ctx: RouteContext<z.infer<typeof withholdingActionsSchema>>) {
  assertContext(ctx);
  const { client, companyId, memberId, input } = ctx;
  await lockAttendance(client, companyId);
  const branch = ctx.branchId ?? null;
  await requirePermission(client, 'approve', 'payroll_result', branch);

  if (input.action === 'batch') dependencyUnavailable('WITHHOLDING_BATCH');
  if (input.action === 'deduction-proof') dependencyUnavailable('WITHHOLDING_PROOF_FILES');

  const table = input.kind === 'filing' ? 'withholding_filing' : 'year_end_settlement';
  const result = await client.query<{ id: string; branch_id: string | null; row_version: string; status: string }>(
    `SELECT id,branch_id,row_version,status FROM app.${table}
     WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR UPDATE`,
    [companyId, input.id, branch]
  );
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Withholding record not found');
  await requirePermission(client, 'approve', 'payroll_result', row.branch_id);
  if (row.row_version !== input.row_version) throw new HttpError(409, 'ROW_VERSION_CONFLICT', 'Stale row version');

  if (input.action === 'cancel') {
    if (row.status !== 'DRAFT') throw new HttpError(409, 'ALREADY_FINALIZED', 'Record cannot be cancelled');
    await client.query(
      `UPDATE app.${table} SET cancelled_at=clock_timestamp(),cancelled_by=$3,
       cancel_reason=$4,updated_by=$3 WHERE company_id=$1 AND id=$2`,
      [companyId, input.id, memberId, input.reason]
    );
    return { id: input.id, cancelled: true };
  }

  dependencyUnavailable('WITHHOLDING_FILING_FILES');
}
