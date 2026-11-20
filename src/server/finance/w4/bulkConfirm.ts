import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { confirmJournal } from './confirm';
import { lockFinancePeriods } from './period';
import { uuid, version, type FinanceContext } from './schema';

export const bulkConfirmSchema = z.object({
  items: z.array(z.object({ id: uuid, row_version: version }).strict()).min(1).max(100)
    .refine(items => new Set(items.map(item => item.id)).size === items.length, 'DUPLICATE_ID'),
}).strict();

export type BulkConfirmInput = z.infer<typeof bulkConfirmSchema>;

/** 건마다 SAVEPOINT: 한 건의 HttpError 는 그 건만 되돌리고 결과에 남긴다. pg 오류는 요청 전체를 되돌린다. */
export async function bulkConfirmJournals(ctx: FinanceContext, input: BulkConfirmInput) {
  await lockFinancePeriods(ctx.client);
  const posted: string[] = [];
  const failed: { id: string; code: string }[] = [];
  for (const item of input.items) {
    await ctx.client.query('SAVEPOINT journal_bulk_item');
    try {
      await confirmJournal(ctx, item.id, item.row_version);
      await ctx.client.query('RELEASE SAVEPOINT journal_bulk_item');
      posted.push(item.id);
    } catch (error) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT journal_bulk_item');
      await ctx.client.query('RELEASE SAVEPOINT journal_bulk_item');
      if (!(error instanceof HttpError)) throw error;
      failed.push({ id: item.id, code: error.code });
    }
  }
  return { posted, failed };
}
