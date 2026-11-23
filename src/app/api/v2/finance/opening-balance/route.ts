import { financeRoute } from '@/server/finance/w4/schema';
import { openingBalanceSchema, readOpeningBalance, saveOpeningBalance } from '@/server/finance/w4/openingBalance';

export const GET = financeRoute({
  method: 'GET',
  handler: ctx => readOpeningBalance(ctx),
});

export const POST = financeRoute({
  method: 'POST',
  schema: openingBalanceSchema,
  handler: ctx => saveOpeningBalance(ctx, ctx.input),
});
