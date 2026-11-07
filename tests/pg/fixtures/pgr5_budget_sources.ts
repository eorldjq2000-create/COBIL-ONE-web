import crypto from 'node:crypto';
import type { BudgetEnv } from './pgr5_budget_db';

export async function isolateAccount(env: BudgetEnv): Promise<BudgetEnv> {
  const account = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.account
    (id,company_id,code,name,account_type,normal_side,valid_from)
    VALUES ($1,$2,$3,'Budget test','EXPENSE','DEBIT','2026-01-01')`, [account, env.seed.companyAId, account]);
  return { ...env, account };
}

export async function expense(env: BudgetEnv, amount: string, options: {
  status?: string; date?: string; dimension?: string; branch?: string;
} = {}) {
  const id = crypto.randomUUID(), line = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.expense_claim
    (id,company_id,branch_id,document_no,claimant_id,expense_date,status)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, env.seed.companyAId, options.branch ?? null,
    `EXP-${id}`, env.seed.memberAId, options.date ?? '2026-05-01', options.status ?? 'APPROVED']);
  await env.admin.query(`INSERT INTO app.expense_line
    (id,company_id,branch_id,expense_claim_id,line_no,account_id,dimension_id,amount_krw)
    VALUES ($1,$2,$3,$4,1,$5,$6,$7)`, [line, env.seed.companyAId, options.branch ?? null,
    id, env.account, options.dimension ?? null, amount]);
  return { id, line };
}

export async function journal(env: BudgetEnv, amount: string, options: {
  date?: string; sourceType?: string; sourceId?: string; dimension?: string; status?: string;
} = {}) {
  const id = crypto.randomUUID();
  const value = BigInt(amount);
  const debit = value > BigInt(0) ? value.toString() : '0';
  const credit = value < BigInt(0) ? (-value).toString() : '0';
  await env.admin.query('BEGIN');
  try {
    await env.admin.query(`INSERT INTO app.journal_entry
      (id,company_id,document_no,posting_date,description,idempotency_key,source_type,source_id)
      VALUES ($1,$2,$3,$4,'Budget fixture',$3,$5,$6)`, [id, env.seed.companyAId, `J-${id}`,
      options.date ?? '2026-05-01', options.sourceType ?? null, options.sourceId ?? null]);
    await env.admin.query(`INSERT INTO app.journal_line
      (company_id,journal_entry_id,line_no,account_id,dimension_id,base_debit_amount,base_credit_amount)
      VALUES ($1,$2,1,$3,$4,$5,$6),($1,$2,2,$7,NULL,$6,$5)`,
    [env.seed.companyAId, id, env.account, options.dimension ?? null, debit, credit, env.seed.arAccountId]);
    if (options.status !== 'DRAFT') await env.admin.query("UPDATE app.journal_entry SET status='POSTED' WHERE id=$1", [id]);
    await env.admin.query('COMMIT');
  } catch (error) { await env.admin.query('ROLLBACK'); throw error; }
  return id;
}

export async function card(env: BudgetEnv, amount: string, options: {
  at?: string; original?: string; dimension?: string; branch?: string;
} = {}) {
  const id = crypto.randomUUID(), corporate = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.corporate_card
    (id,company_id,card_token,masked_card_no) VALUES ($1::uuid,$2,$1::text,'****')`, [corporate, env.seed.companyAId]);
  await env.admin.query(`INSERT INTO app.card_transaction
    (id,company_id,branch_id,corporate_card_id,provider_transaction_id,approved_at,
     amount_krw,account_id,dimension_id,original_transaction_id)
    VALUES ($1::uuid,$2,$3,$4,$1::text,$5,$6,$7,$8,$9)`, [id, env.seed.companyAId, options.branch ?? null, corporate,
    options.at ?? '2026-05-01T00:00:00+09:00', amount, env.account, options.dimension ?? null, options.original ?? null]);
  return id;
}

export async function cardClaim(env: BudgetEnv, cardId: string, expenseLineId: string, amount: string) {
  await env.admin.query(`INSERT INTO app.card_claim
    (company_id,card_transaction_id,expense_line_id,claimed_amount_krw) VALUES ($1,$2,$3,$4)`,
  [env.seed.companyAId, cardId, expenseLineId, amount]);
}
