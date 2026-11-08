import { defineRoute } from '@/server/http/defineRoute';
import { MatchSchema } from '@/server/engines/bankrec/schema';
import { matchTransaction } from '@/server/engines/bankrec/manual';
import { transactionId } from '@/server/engines/bankrec/context';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'bank_reconciliation',
  requireMfa: true,
  schema: MatchSchema,
  handler: (ctx) => matchTransaction(ctx, transactionId(ctx.params), ctx.input),
});
