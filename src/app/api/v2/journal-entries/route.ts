import { financeRoute, journalSchema, listSchema } from '@/server/finance/w4/schema';
import { listJournals } from '@/server/finance/w4/read';
import { createJournal } from '@/server/finance/w4/write';

export const GET = financeRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'journal_entry',
  module: 'F',
  schema: listSchema,
  readOnly: true,
  handler: (ctx: any) => listJournals(ctx, ctx.input),
} as any);

export const POST = financeRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'journal_entry',
  module: 'F',
  schema: journalSchema,
  handler: (ctx: any) => createJournal(ctx, ctx.input),
} as any);
