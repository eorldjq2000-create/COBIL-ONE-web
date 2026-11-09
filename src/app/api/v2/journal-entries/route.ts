import { financeRoute, journalSchema, listSchema } from '@/server/finance/w4/schema';
import { listJournals } from '@/server/finance/w4/read';
import { createJournal } from '@/server/finance/w4/write';

export const GET = financeRoute({ method: 'GET', action: 'read', resourceType: 'journal_entry',
  schema: listSchema, readOnly: true, handler: ctx => listJournals(ctx, ctx.input) });

export const POST = financeRoute({ method: 'POST', action: 'create', resourceType: 'journal_entry',
  schema: journalSchema, handler: ctx => createJournal(ctx, ctx.input) });
