import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';
import { assertContext, dependencyUnavailable, requirePermission, requireScope, uuid } from './schema';

export const filingQuery = z.object({
  year_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  status: z.enum(['DRAFT', 'VALIDATED', 'FILED', 'DISCARDED']).optional(),
}).strict();
export const yearEndQuery = z.object({
  tax_year: z.coerce.number().int().min(2020).max(2035).optional(), employee_id: uuid.optional(),
  status: z.enum(['DRAFT', 'FINALIZED', 'FILED', 'CANCELLED']).optional(),
}).strict();

const filingColumns = `id,branch_id,document_no,to_char(period_month,'YYYY-MM') AS period_month,status,
  total_paid_krw,income_tax_krw,local_tax_krw,created_at,updated_at`;
const yearEndColumns = `id,branch_id,tax_year,employee_id,status,settlement_amount_krw,created_at,updated_at`;

export async function readWithholding(ctx: RouteContext, kind: 'filing' | 'year-end', detail = false) {
  assertContext(ctx);
  const table = kind === 'filing' ? 'withholding_filing' : 'year_end_settlement';
  await requireScope(ctx.client, ctx.companyId, ctx.branchId ?? null);
  await requirePermission(ctx.client, 'read', table, ctx.branchId ?? null);
  const values: unknown[] = [ctx.companyId, ctx.branchId ?? null];
  const where = ['company_id=$1', '($2::uuid IS NULL OR branch_id=$2)', 'cancelled_at IS NULL'];
  const filter = (column: string, value: unknown) => {
    values.push(value);
    where.push(`${column}=$${values.length}`);
  };
  if (detail) {
    const id = uuid.safeParse(ctx.params.id);
    if (!id.success) throw new HttpError(400, 'INVALID_ID', 'Invalid identifier');
    filter('id', id.data);
  } else {
    const input = ctx.input;
    if (input.year_month !== undefined) filter('period_month', `${input.year_month}-01`);
    if (input.tax_year !== undefined) filter('tax_year', input.tax_year);
    if (input.employee_id !== undefined) filter('employee_id', input.employee_id);
    if (input.status !== undefined) filter('status', input.status);
  }
  const result = await ctx.client.query(`SELECT ${kind === 'filing' ? filingColumns : yearEndColumns}
    FROM app.${table} WHERE ${where.join(' AND ')} ORDER BY created_at DESC,id LIMIT 100`, values);
  const rows = [];
  for (const row of result.rows) {
    await requirePermission(ctx.client, 'read', table, row.branch_id);
    delete row.branch_id;
    for (const key of kind === 'filing' ? ['total_paid_krw', 'income_tax_krw', 'local_tax_krw'] : ['settlement_amount_krw']) {
      row[key] = row[key] === null ? null : serializeBigInt(BigInt(row[key]));
    }
    rows.push(row);
  }
  if (detail) {
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Record not found');
    return { success: true, data: rows[0] };
  }
  return { success: true, count: rows.length, rows };
}

export const downloadQuery = z.object({ file_id: uuid }).strict();
export async function downloadApplication(ctx: RouteContext<z.infer<typeof downloadQuery>>) {
  assertContext(ctx);
  const id = uuid.safeParse(ctx.params.id);
  if (!id.success) throw new HttpError(400, 'INVALID_ID', 'Invalid identifier');
  const application = await ctx.client.query(`SELECT id,branch_id FROM app.application WHERE company_id=$1
    AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR SHARE`,
  [ctx.companyId, id.data, ctx.branchId ?? null]);
  const row = application.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Application not found');
  await requirePermission(ctx.client, 'read', 'application', row.branch_id);
  await requirePermission(ctx.client, 'read', 'candidate', row.branch_id);
  await requirePermission(ctx.client, 'read', 'file_object', row.branch_id);
  const file = await ctx.client.query(`SELECT f.id FROM app.file_object f JOIN app.file_link l
    ON l.company_id=f.company_id AND l.file_object_id=f.id WHERE f.company_id=$1 AND f.id=$2
    AND f.status='AVAILABLE' AND f.cancelled_at IS NULL AND l.cancelled_at IS NULL
    AND l.owner_type='application' AND l.owner_id=$3 AND l.purpose='resume'
    AND f.branch_id IS NOT DISTINCT FROM $4::uuid AND l.branch_id IS NOT DISTINCT FROM $4::uuid FOR SHARE OF f,l`,
  [ctx.companyId, ctx.input.file_id, row.id, row.branch_id]);
  if (file.rowCount !== 1) throw new HttpError(404, 'NOT_FOUND', 'File not found');
  // C must deliver the scoped binary and its download audit as one successful operation.
  dependencyUnavailable('SENSITIVE_DOWNLOAD');
}
