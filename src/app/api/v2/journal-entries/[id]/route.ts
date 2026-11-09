import { financeRoute, patchSchema, recordId } from '@/server/finance/w4/schema';
import { readJournal } from '@/server/finance/w4/read';
import { replaceJournal } from '@/server/finance/w4/write';

export const GET = financeRoute({ method: 'GET', action: 'read', resourceType: 'journal_entry',
  readOnly: true, handler: ctx => readJournal(ctx, recordId(ctx.params)) });

export const PATCH = financeRoute({ method: 'PATCH', action: 'update', resourceType: 'journal_entry',
  schema: patchSchema, handler: ctx => replaceJournal(ctx, recordId(ctx.params), ctx.input.row_version,
    { header: ctx.input.header, lines: ctx.input.lines }) });
