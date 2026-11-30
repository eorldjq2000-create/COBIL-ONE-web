import type { PoolClient } from 'pg';
import { confirmJournal } from './confirm';
import { createJournal } from './write';
import type { FinanceContext, JournalInput, JournalSource } from './schema';

export async function shouldCreateAutoJournalAsDraft(client: PoolClient, companyId: string): Promise<boolean> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM app.company_setting
     WHERE company_id = $1 AND setting_key = 'autoJournalAsDraft' AND cancelled_at IS NULL
       AND effective_from <= CURRENT_TIMESTAMP
       AND (effective_to IS NULL OR effective_to > CURRENT_TIMESTAMP)
     ORDER BY effective_from DESC, id DESC LIMIT 1`,
    [companyId],
  );
  return res.rows[0]?.value === true;
}

export async function createAutoJournal(ctx: FinanceContext, input: JournalInput, source: JournalSource) {
  const entry = await createJournal(ctx, input, source);
  if (await shouldCreateAutoJournalAsDraft(ctx.client, ctx.companyId)) {
    return entry;
  }
  return confirmJournal(ctx, entry.id, entry.row_version);
}

export async function findAccountsByCode(
  client: PoolClient,
  companyId: string,
  codes: string[],
  day: string,
  branchId?: string | null,
): Promise<Map<string, string>> {
  const res = await client.query<{ id: string; code: string }>(
    `SELECT id, code FROM app.account
     WHERE company_id = $1 AND code = ANY($2::text[]) AND status = 'ACTIVE' AND cancelled_at IS NULL
       AND valid_from <= $3 AND (valid_to IS NULL OR valid_to >= $3)
       AND (branch_id IS NULL OR branch_id = $4)
     ORDER BY branch_id NULLS LAST, id FOR SHARE`,
    [companyId, codes, day, branchId ?? null],
  );
  const map = new Map<string, string>();
  for (const row of res.rows) {
    if (!map.has(row.code)) map.set(row.code, row.id);
  }
  return map;
}

export async function resolveActorMemberId(client: PoolClient, fallback?: string | null): Promise<string | null> {
  const res = await client.query<{ id: string | null }>('SELECT app.current_actor_id() AS id');
  return res.rows[0]?.id ?? fallback ?? null;
}
