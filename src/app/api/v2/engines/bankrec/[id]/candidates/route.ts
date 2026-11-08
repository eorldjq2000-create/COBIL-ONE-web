import { defineRoute } from '@/server/http/defineRoute';
import { listCandidates } from '@/server/engines/bankrec/read';
import { transactionId } from '@/server/engines/bankrec/context';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'bank_reconciliation',
  readOnly: true,
  requireMfa: true,
  handler: (ctx) => listCandidates(ctx, transactionId(ctx.params)),
});
