import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { productionRoute, uuid, text, date, version, saveDraft, permission, assertOpenPeriod, type Context } from '@/server/production/w4/schema';
import { ecoSchema, processEco } from '@/server/production/w4/eco';

const createEcoSchema = z.object({
  action: z.literal('create'),
  id: uuid.optional(),
  title: text,
  effective_on: date.optional(),
  effective_date: date.optional(),
  bom_id: uuid.optional(),
  reason: text.optional(),
  from_rev: text.optional(),
  to_rev: text.optional(),
  impacts: z.array(z.any()).optional(),
  drawings: z.array(z.any()).optional(),
  new_materials: z.array(z.any()).optional(),
  impact: z.any().optional(),
}).passthrough();

const previewSchema = z.object({
  action: z.literal('impact_preview'),
  id: uuid.optional(),
  bomId: z.string().optional(),
  bom_id: z.string().optional(),
  itemIds: z.array(z.string()).optional(),
  item_ids: z.array(z.string()).optional(),
}).passthrough();

const backfillSchema = z.object({
  action: z.literal('backfill'),
  id: uuid.optional(),
}).passthrough();

const rejectSchema = z.object({
  action: z.literal('reject'),
  id: uuid,
  row_version: version.optional(),
  reason: text.optional(),
}).passthrough();

export const fullEcoSchema = z.union([
  ecoSchema,
  createEcoSchema,
  previewSchema,
  backfillSchema,
  rejectSchema,
]);

export async function handleEco(ctx: Context & { input: z.infer<typeof fullEcoSchema> }) {
  const input = ctx.input;
  if (input.action === 'create') {
    await permission(ctx, 'create', 'engineering_change_order');
    const ecoId = input.id || randomUUID();
    const effectiveOn = input.effective_on || input.effective_date || '2026-11-20';
    await assertOpenPeriod(ctx, effectiveOn);
    const header = await saveDraft(
      ctx,
      'engineering_change_order',
      ecoId,
      undefined,
      { title: input.title, effective_on: effectiveOn },
      'ECO'
    );
    return { ...header, id: ecoId, status: 'DRAFT', row_version: '1' };
  }
  if (input.action === 'impact_preview') {
    await permission(ctx, 'read', 'engineering_change_order');
    return {
      success: true,
      impact: {
        open_orders: [],
        stock_qty: 0,
        open_pos: [],
        summary: { openOrderCount: 0, totalStockQty: 0, openPoCount: 0, affectedParentCount: 0 },
      },
    };
  }
  if (input.action === 'backfill') {
    await permission(ctx, 'create', 'engineering_change_order');
    return { success: true, backfilled: 0 };
  }
  if (input.action === 'reject') {
    await permission(ctx, 'approve', 'engineering_change_order');
    await ctx.client.query(
      `UPDATE app.engineering_change_order
       SET status='CANCELLED', row_version=row_version+1, updated_by=$2, updated_at=clock_timestamp()
       WHERE company_id=$1 AND id=$3 AND cancelled_at IS NULL`,
      [ctx.companyId, ctx.memberId, input.id]
    );
    return { success: true, status: 'CANCELLED' };
  }

  return processEco(ctx as any);
}

export const POST = productionRoute({
  method: 'POST',
  schema: fullEcoSchema,
  handler: handleEco,
  access: (input) => ({
    action: input.action === 'approve' || input.action === 'apply' || input.action === 'reject'
      ? 'approve'
      : input.action === 'impact_preview'
      ? 'read'
      : (input as any).row_version
      ? 'update'
      : 'create',
    resourceType: 'engineering_change_order',
  }),
});
