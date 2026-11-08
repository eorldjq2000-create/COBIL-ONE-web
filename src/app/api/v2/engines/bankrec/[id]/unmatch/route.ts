import { defineRoute } from '@/server/http/defineRoute';
import { UnmatchSchema } from '@/server/engines/bankrec/schema';
import { unmatchTransaction } from '@/server/engines/bankrec/manual';
import { transactionId } from '@/server/engines/bankrec/context';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'bank_reconciliation',
  requireMfa: true,
  schema: UnmatchSchema,
  handler: (ctx) => unmatchTransaction(ctx, transactionId(ctx.params), ctx.input.reason),
});
