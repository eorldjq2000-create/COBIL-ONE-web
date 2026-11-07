import type { PoolClient } from 'pg';
import type { Sources } from './types';

// Read only accounting identifiers, dates and KRW values, never card/provider/claimant PII.
// All reads run under the company advisory lock held by loadBudget.
export async function loadSources(client: PoolClient, companyId: string, branchId: string | null): Promise<Sources> {
  const parameters = [companyId, branchId];
  const journals = await client.query<Sources['journals'][number]>(
    `SELECT l.id, j.posting_date::text AS date,
       CASE WHEN a.id IS NOT NULL THEN l.account_id END AS account_id, l.dimension_id,
       (l.base_debit_amount::numeric - l.base_credit_amount)::text AS amount_krw,
       j.source_type, j.source_id
     FROM app.journal_entry j
     JOIN app.journal_line l ON l.company_id = j.company_id AND l.journal_entry_id = j.id
     LEFT JOIN app.account a ON a.company_id = l.company_id AND a.id = l.account_id
     WHERE j.company_id = $1 AND ($2::uuid IS NULL OR j.branch_id = $2)
       AND j.status = 'POSTED' AND j.cancelled_at IS NULL AND l.cancelled_at IS NULL
       AND (a.account_type = 'EXPENSE' OR a.id IS NULL)`, parameters);
  const expenses = await client.query<Sources['expenses'][number]>(
    `SELECT l.id, e.id AS claim_id, e.expense_date::text AS date, e.status,
       CASE WHEN a.id IS NOT NULL THEN l.account_id END AS account_id,
       l.dimension_id, l.amount_krw::text
     FROM app.expense_claim e
     JOIN app.expense_line l ON l.company_id = e.company_id AND l.expense_claim_id = e.id
     LEFT JOIN app.account a ON a.company_id = l.company_id AND a.id = l.account_id
       AND a.account_type = 'EXPENSE'
     WHERE e.company_id = $1 AND ($2::uuid IS NULL OR e.branch_id = $2)
       AND e.status IN ('DRAFT','SUBMITTED','APPROVED','PAID')
       AND e.cancelled_at IS NULL AND l.cancelled_at IS NULL`, parameters);
  const cards = await client.query<Sources['cards'][number]>(
    `SELECT c.id, (c.approved_at AT TIME ZONE 'Asia/Seoul')::date::text AS date,
       CASE WHEN a.id IS NOT NULL THEN c.account_id END AS account_id,
       c.dimension_id, c.amount_krw::text, c.original_transaction_id
     FROM app.card_transaction c
     LEFT JOIN app.account a ON a.company_id = c.company_id AND a.id = c.account_id
       AND a.account_type = 'EXPENSE'
     WHERE c.company_id = $1 AND ($2::uuid IS NULL OR c.branch_id = $2)
       AND c.status <> 'CANCELLED' AND c.cancelled_at IS NULL`, parameters);
  const claims = await client.query<Sources['claims'][number]>(
    `SELECT cc.card_transaction_id AS card_id, cc.expense_line_id,
       cc.claimed_amount_krw::text AS amount_krw
     FROM app.card_claim cc
     JOIN app.card_transaction c ON c.company_id = cc.company_id AND c.id = cc.card_transaction_id
     WHERE cc.company_id = $1 AND ($2::uuid IS NULL OR c.branch_id = $2)
       AND c.status <> 'CANCELLED' AND c.cancelled_at IS NULL AND cc.cancelled_at IS NULL`, parameters);
  return { journals: journals.rows, expenses: expenses.rows, cards: cards.rows, claims: claims.rows };
}
