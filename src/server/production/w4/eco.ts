import { z } from 'zod';
import { todayKst } from '@/server/time/kstDate';
import { uuid, text, date, version, assertItem, assertOpenPeriod, conflict, lockRow,
  permission, replaceChildren, saveDraft, unavailable, type Context } from './schema';
import { assertUnique } from './bomRouting';

const impact = z.object({ id: uuid, resource_type: z.enum(['bom', 'routing', 'item']),
  resource_id: uuid, impact: z.object({ description: text }).strict() }).strict();
const drawing = z.object({ id: uuid, item_id: uuid, drawing_no: text,
  revision: text, file_object_id: uuid }).strict();
const save = z.object({ action: z.literal('save'), id: uuid, row_version: version.optional(),
  title: text, effective_on: date, impacts: z.array(impact).min(1).max(1000),
  drawings: z.array(drawing).max(1000) }).strict();
const state = z.object({ action: z.enum(['review', 'approve', 'apply']), id: uuid,
  row_version: version, approval_id: uuid.optional(),
}).strict().refine((value) => value.action === 'approve' ? !!value.approval_id : !value.approval_id);
export const ecoSchema = z.union([save, state]);

export async function processEco(ctx: Context & { input: z.infer<typeof ecoSchema> }) {
  const input = ctx.input;
  await permission(ctx, input.action === 'approve' || input.action === 'apply' ? 'approve' :
    input.row_version ? 'update' : 'create', 'engineering_change_order');
  await ctx.client.query(`LOCK TABLE app.engineering_change_order,app.eco_impact,app.drawing_revision
    IN SHARE ROW EXCLUSIVE MODE NOWAIT`);
  if (input.action === 'save') {
    await assertOpenPeriod(ctx, input.effective_on);
    assertUnique(input.impacts.map((row) => row.id));
    assertUnique(input.impacts.map((row) => `${row.resource_type}/${row.resource_id}`));
    assertUnique(input.drawings.map((row) => row.id));
    assertUnique(input.drawings.map((row) => `${row.drawing_no}/${row.revision}`));
    for (const row of input.impacts) {
      if (row.resource_type === 'item') await assertItem(ctx, row.resource_id);
      else await lockRow(ctx, row.resource_type, row.resource_id);
    }
    for (const row of input.drawings) {
      await assertItem(ctx, row.item_id);
      await permission(ctx, 'read', 'file_object');
      const file = await ctx.client.query(`SELECT id FROM app.file_object
        WHERE company_id=$1 AND id=$2 AND (branch_id IS NULL OR branch_id=$3::uuid)
        AND status='AVAILABLE' AND cancelled_at IS NULL FOR SHARE`,
      [ctx.companyId, row.file_object_id, ctx.branchId ?? null]);
      if (!file.rows.length) conflict('DRAWING_FILE_UNAVAILABLE');
    }
    const header = await saveDraft(ctx, 'engineering_change_order', input.id, input.row_version,
      { title: input.title, effective_on: input.effective_on }, 'ECO');
    await replaceChildren(ctx, 'eco_impact', 'eco_id', input.id, input.impacts);
    await replaceChildren(ctx, 'drawing_revision', 'eco_id', input.id, input.drawings);
    return { header, rows_written: { impacts: input.impacts.length, drawings: input.drawings.length } };
  }
  const header = await lockRow(ctx, 'engineering_change_order', input.id, input.row_version, 'effective_on::text');
  await assertOpenPeriod(ctx, header.effective_on);
  if (input.action === 'review') {
    if (header.status !== 'DRAFT') conflict('ECO_STATE_INVALID');
    const rows = await ctx.client.query(`SELECT id FROM app.eco_impact WHERE company_id=$1
      AND eco_id=$2 AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL FOR UPDATE`,
    [ctx.companyId, input.id, ctx.branchId ?? null]);
    if (!rows.rows.length) conflict('ECO_IMPACTS_REQUIRED');
    return (await ctx.client.query(`UPDATE app.engineering_change_order SET status='IMPACT_REVIEW',
      row_version=row_version+1,updated_by=$2,updated_at=clock_timestamp()
      WHERE id=$1 RETURNING id,status,row_version::text`, [input.id, ctx.memberId])).rows[0];
  }
  if (input.action === 'approve') {
    if (header.status !== 'IMPACT_REVIEW') conflict('ECO_STATE_INVALID');
    unavailable('APPROVAL_VERSION_NOT_INTEGRATED');
  }
  if (header.status !== 'APPROVED' || !header.effective_on || header.effective_on > todayKst()) {
    conflict('ECO_NOT_EFFECTIVE');
  }
  // C must preserve production BOM snapshots and bind the approved revision before application.
  unavailable('ECO_SNAPSHOT_NOT_INTEGRATED');
}
