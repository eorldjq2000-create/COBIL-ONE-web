import { financeRoute } from '@/server/finance/w4/schema';
import { assetsReadSchema, assetsSchema, manageAssets, readAssets } from '@/server/finance/w4/assets';

export const GET = financeRoute({
  method: 'GET',
  schema: assetsReadSchema,
  handler: ctx => readAssets(ctx, ctx.input.asset_id),
});

export const POST = financeRoute({
  method: 'POST',
  schema: assetsSchema,
  handler: ctx => manageAssets(ctx, ctx.input),
});
