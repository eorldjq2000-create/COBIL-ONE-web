import { financeRoute, confirmSchema, recordId } from '@/server/finance/w4/schema';
import { confirmJournal } from '@/server/finance/w4/confirm';

export const POST = financeRoute({ method: 'POST', action: 'approve', resourceType: 'journal_entry',
  schema: confirmSchema, successStatus: 200,
  handler: ctx => confirmJournal(ctx, recordId(ctx.params), ctx.input.row_version) });
