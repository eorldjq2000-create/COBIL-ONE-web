import { financeRoute, reverseSchema, recordId } from '@/server/finance/w4/schema';
import { reverseJournal } from '@/server/finance/w4/reverse';

export const POST = financeRoute({ method: 'POST', action: 'approve', resourceType: 'journal_entry',
  schema: reverseSchema, handler: ctx => reverseJournal(ctx, recordId(ctx.params), ctx.input) });
