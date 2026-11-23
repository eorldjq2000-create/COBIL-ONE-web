import { financeRoute } from '@/server/finance/w4/schema';
import { postingModeSchema, readPostingMode, savePostingMode } from '@/server/finance/w4/postingMode';

export const GET = financeRoute({
  method: 'GET',
  handler: ctx => readPostingMode(ctx),
});

export const PUT = financeRoute({
  method: 'PUT',
  schema: postingModeSchema,
  handler: ctx => savePostingMode(ctx, ctx.input),
});
