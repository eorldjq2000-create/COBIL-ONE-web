import { defineRoute } from '@/server/http/defineRoute';
import { EmptySchema } from '@/server/engines/bankrec/schema';
import { confirmTransaction } from '@/server/engines/bankrec/manual';
import { transactionId } from '@/server/engines/bankrec/context';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'bank_reconciliation',
  requireMfa: true,
  schema: EmptySchema,
  handler: (ctx) => confirmTransaction(ctx, transactionId(ctx.params)),
});
