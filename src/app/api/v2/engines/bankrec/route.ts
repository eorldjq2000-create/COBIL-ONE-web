import { defineRoute } from '@/server/http/defineRoute';
import { ListSchema } from '@/server/engines/bankrec/schema';
import { listReconciliations } from '@/server/engines/bankrec/read';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'bank_reconciliation', schema: ListSchema, readOnly: true,
  requireMfa: true,
  handler: (ctx) => listReconciliations(ctx, ctx.input),
});
