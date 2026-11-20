import { financeRoute } from '@/server/finance/w4/schema';
import { bulkConfirmJournals, bulkConfirmSchema } from '@/server/finance/w4/bulkConfirm';

export const POST = financeRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'journal_entry',
  module: 'F',
  schema: bulkConfirmSchema,
  successStatus: 200,
  handler: (ctx: any) => bulkConfirmJournals(ctx, ctx.input),
} as any);
