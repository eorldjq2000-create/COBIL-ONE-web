import { financeRoute } from '@/server/finance/w4/schema';
import { journalToolsSchema, manageJournalTools } from '@/server/finance/w4/journalTools';

export const POST = financeRoute({
  method: 'POST',
  schema: journalToolsSchema,
  handler: ctx => manageJournalTools(ctx, ctx.input),
});
