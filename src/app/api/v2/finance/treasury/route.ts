import { financeRoute } from '@/server/finance/w4/schema';
import { manageTreasury, readTreasury, treasuryReadSchema, treasurySchema } from '@/server/finance/w4/treasury';

export const GET = financeRoute({
  method: 'GET',
  schema: treasuryReadSchema,
  handler: ctx => readTreasury(ctx, ctx.input),
});

export const POST = financeRoute({
  method: 'POST',
  schema: treasurySchema,
  handler: ctx => manageTreasury(ctx, ctx.input),
});
