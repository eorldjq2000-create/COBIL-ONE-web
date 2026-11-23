import { z } from 'zod';
import { DEFAULT_POSTING_MODE, isValidPostingMode, type PostingMode } from '@/lib/finance/postingMode';
import { permission, type FinanceContext } from './schema';

const SETTING_KEY = 'finance_posting_mode';

export const postingModeSchema = z.object({
  mode: z.enum(['IMMEDIATE', 'IMPORTANT_ONLY', 'ALL']),
}).strict();

export async function readPostingMode(ctx: FinanceContext): Promise<{ mode: PostingMode }> {
  await permission(ctx, 'read', 'journal_entry');
  const res = await ctx.client.query<{ value: unknown }>(
    `SELECT value FROM app.company_setting
     WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL
     ORDER BY effective_from DESC, id DESC
     LIMIT 1`,
    [ctx.companyId, SETTING_KEY]
  );
  const raw = (res.rows[0]?.value as { mode?: unknown } | undefined)?.mode;
  return { mode: isValidPostingMode(raw) ? raw : DEFAULT_POSTING_MODE };
}

export async function savePostingMode(
  ctx: FinanceContext,
  input: z.infer<typeof postingModeSchema>
): Promise<{ mode: PostingMode }> {
  await permission(ctx, 'update', 'journal_entry');
  const current = await ctx.client.query<{ id: string }>(
    `SELECT id FROM app.company_setting
     WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL`,
    [ctx.companyId, SETTING_KEY]
  );
  for (const row of current.rows) {
    await ctx.client.query(
      `SELECT app.manage_company_setting('CANCEL', $1, $2, '{}'::jsonb, $3)`,
      [ctx.companyId, SETTING_KEY, row.id]
    );
  }
  await ctx.client.query(
    `SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)`,
    [ctx.companyId, SETTING_KEY, JSON.stringify({ mode: input.mode })]
  );
  return { mode: input.mode };
}
