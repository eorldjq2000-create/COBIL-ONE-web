import { defineRoute } from '@/server/http/defineRoute';
import { RunSchema } from '@/server/engines/bankrec/schema';
import { runBankrec } from '@/server/engines/bankrec/run';

export const POST = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'bank_reconciliation', schema: RunSchema,
  requireMfa: true,
  handler: (ctx) => runBankrec(ctx, ctx.input),
});
