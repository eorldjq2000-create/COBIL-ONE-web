import { z } from 'zod';
import { quantity } from '@/server/engines/mrp/calcNumeric';
import { uuid, date, text, version, positive, ratio, minutes, assertItem, conflict,
  lockRow, permission, replaceChildren, saveDraft, unavailable, type Context } from './schema';

const component = z.object({ id: uuid, component_item_id: uuid, quantity: positive,
  scrap_rate: ratio.default('0'), substitute_group: text.nullable().optional() }).strict();
const operation = z.object({ id: uuid, sequence_no: z.number().int().min(1).max(10000),
  operation_code: text, work_center_id: uuid, setup_minutes: minutes, run_minutes: minutes }).strict();
const bom = z.object({ action: z.literal('save_bom'), id: uuid, row_version: version.optional(),
  item_id: uuid, revision: text, valid_from: date, valid_to: date.nullable().optional(),
  yield_rate: ratio.refine((value) => quantity(value) > BigInt(0)),
  components: z.array(component).min(1).max(1000),
}).strict().refine((value) => !value.valid_to || value.valid_from <= value.valid_to);
const routing = z.object({ action: z.literal('save_routing'), id: uuid, row_version: version.optional(),
  item_id: uuid, code: text, revision: text, operations: z.array(operation).min(1).max(1000) }).strict();
const approve = z.object({ action: z.literal('approve'), kind: z.enum(['BOM', 'ROUTING']),
  id: uuid, row_version: version, approval_id: uuid }).strict();
export const bomRoutingSchema = z.union([bom, routing, approve]);

export function assertUnique<T extends string | number>(values: T[]) {
  if (new Set(values).size !== values.length) conflict('DUPLICATE_ROW');
}

export async function saveBomRouting(ctx: Context & { input: z.infer<typeof bomRoutingSchema> }) {
  const input = ctx.input;
  const table = input.action === 'save_bom' || (input.action === 'approve' && input.kind === 'BOM') ? 'bom' : 'routing';
  await permission(ctx, input.action === 'approve' ? 'approve' : input.row_version ? 'update' : 'create', table);
  // Includes inserts from concurrent SQL callers; N-only advisory locks would not cover them.
  await ctx.client.query(`LOCK TABLE app.bom,app.bom_component,app.routing,app.routing_operation
    IN SHARE ROW EXCLUSIVE MODE NOWAIT`);
  if (input.action === 'approve') {
    const row = await lockRow(ctx, table, input.id, input.row_version);
    if (row.status !== 'DRAFT') conflict('PARENT_IMMUTABLE');
    // A's current condition_snapshot only binds an amount, not the reviewed BOM/routing version.
    unavailable('APPROVAL_VERSION_NOT_INTEGRATED');
  }
  await assertItem(ctx, input.item_id);
  if (input.action === 'save_bom') {
    assertUnique(input.components.map((row) => row.id));
    assertUnique(input.components.map((row) => row.component_item_id));
    for (const row of input.components) await assertItem(ctx, row.component_item_id);
    await assertAcyclic(ctx, input.item_id, input.id, input.components.map((row) => row.component_item_id));
    const header = await saveDraft(ctx, 'bom', input.id, input.row_version, {
      item_id: input.item_id, revision: input.revision, valid_from: input.valid_from,
      valid_to: input.valid_to ?? null, yield_rate: input.yield_rate,
    });
    await replaceChildren(ctx, 'bom_component', 'bom_id', input.id, input.components);
    return { header, rows_written: input.components.length };
  }
  assertUnique(input.operations.map((row) => row.id));
  assertUnique(input.operations.map((row) => row.sequence_no));
  if (input.operations.some((row, index) => row.sequence_no !== index + 1)) conflict('OPERATION_SEQUENCE');
  for (const row of input.operations) {
    const center = await lockRow(ctx, 'equipment', row.work_center_id);
    if (center.status !== 'ACTIVE') conflict('WORK_CENTER_UNAVAILABLE');
  }
  const header = await saveDraft(ctx, 'routing', input.id, input.row_version, {
    item_id: input.item_id, code: input.code, revision: input.revision,
  });
  await replaceChildren(ctx, 'routing_operation', 'routing_id', input.id, input.operations);
  return { header, rows_written: input.operations.length };
}

async function assertAcyclic(ctx: Context, item: string, id: string, components: string[]) {
  const cycle = await ctx.client.query(`WITH RECURSIVE reachable(item_id) AS (
    SELECT unnest($4::uuid[])
    UNION
    SELECT c.component_item_id FROM reachable r JOIN app.bom b ON b.item_id=r.item_id
      AND b.company_id=$1 AND (b.branch_id IS NULL OR b.branch_id=$2::uuid)
      AND b.id<>$3 AND b.cancelled_at IS NULL AND b.status<>'OBSOLETE'
    JOIN app.bom_component c ON c.company_id=b.company_id AND c.bom_id=b.id
      AND c.cancelled_at IS NULL AND (c.branch_id IS NULL OR c.branch_id=$2::uuid)
  ) SELECT 1 FROM reachable WHERE item_id=$5 LIMIT 1`,
  [ctx.companyId, ctx.branchId ?? null, id, components, item]);
  if (cycle.rows.length) conflict('BOM_CYCLE');
}
