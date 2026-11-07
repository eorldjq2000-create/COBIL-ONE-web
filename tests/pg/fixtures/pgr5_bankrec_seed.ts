import { randomUUID } from 'node:crypto';
import { withRequest } from '../../../src/server/db/withRequest';
import type { BankrecEnv } from './pgr5_bankrec_env';

export async function seedBankAccount(env: BankrecEnv, branch: string | null = env.seed.branchAId,
  company = env.seed.companyAId) {
  const id = randomUUID();
  await env.admin.query(`INSERT INTO app.bank_account
    (id,company_id,branch_id,bank_code,account_ciphertext,account_hmac,masked_account)
    VALUES ($1,$2,$3,'TEST',decode('01','hex'),decode($4,'hex'),'***')`,
  [id, company, branch, id.replaceAll('-', '')]);
  return id;
}

export async function seedPair(env: BankrecEnv, options: {
  accountId?: string; amount?: string; date?: string; occurredAt?: string; postingDate?: string;
  noTransaction?: boolean; noCandidate?: boolean; openItem?: boolean; draft?: boolean;
  summary?: string; description?: string; branch?: string;
} = {}) {
  const branch = options.branch ?? env.seed.branchAId;
  const accountId = options.accountId ?? await seedBankAccount(env, branch);
  const txId = randomUUID(), entryId = randomUUID(), lineId = randomUUID();
  const openItemId = options.openItem ? randomUUID() : null;
  const amount = options.amount ?? '50000';
  const signed = BigInt(amount);
  const abs = (signed < 0n ? -signed : signed).toString();
  const date = options.date ?? '2026-10-01';
  if (!options.noTransaction) {
    await env.admin.query(`INSERT INTO app.bank_transaction
      (id,company_id,branch_id,bank_account_id,provider,provider_transaction_id,raw_payload,
       raw_hash,occurred_at,amount_krw,summary)
      VALUES ($1::uuid,$2,$3,$4,'TEST',$1::uuid::text,'{"secret":"must-not-leak"}',decode('01','hex'),$5,$6,$7)`,
    [txId, env.seed.companyAId, branch, accountId,
      options.occurredAt ?? `${date}T12:00:00+09:00`, amount, options.summary ?? 'Acme']);
  }
  if (!options.noCandidate) {
    await env.admin.query('BEGIN');
    try {
      await env.admin.query(`INSERT INTO app.journal_entry
        (id,company_id,branch_id,document_no,posting_date,description,idempotency_key)
        VALUES ($1::uuid,$2,$3,$1::uuid::text,$4,$5,$1::uuid::text)`,
      [entryId, env.seed.companyAId, branch, options.postingDate ?? date, options.description ?? 'Acme']);
      await env.admin.query(`INSERT INTO app.journal_line
        (id,company_id,branch_id,journal_entry_id,line_no,account_id,party_id,base_debit_amount,
         base_credit_amount,bank_account_id,memo)
        VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9,$10),($11,$2,$3,$4,2,$12,NULL,$8,$7,NULL,'offset')`,
      [lineId, env.seed.companyAId, branch, entryId,
        options.openItem ? env.seed.arAccountId : env.bankLedgerId,
        options.openItem ? env.seed.partyId : null,
        signed > 0n ? abs : '0', signed < 0n ? abs : '0', accountId,
        options.description ?? 'Acme', randomUUID(), env.seed.revAccountId]);
      if (!options.draft) await env.admin.query(`UPDATE app.journal_entry SET status='POSTED' WHERE id=$1`, [entryId]);
      await env.admin.query('COMMIT');
    } catch (error) {
      await env.admin.query('ROLLBACK');
      throw error;
    }
    if (openItemId) {
      await env.admin.query("UPDATE app.account SET control_type='AR' WHERE id=$1", [env.seed.arAccountId]);
      await env.admin.query('ALTER TABLE app.open_item_allocation DISABLE TRIGGER guard_openalloc_result');
      await withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, async client => {
        await client.query(`INSERT INTO app.open_item
          (id,company_id,branch_id,party_id,journal_line_id,account_id,ledger_side,original_amount_krw)
          VALUES ($1,$2,$3,$4,$5,$6,'AR',$7)`,
        [openItemId, env.seed.companyAId, branch, env.seed.partyId, lineId, env.seed.arAccountId, amount]);
      });
    }
  }
  return { txId, entryId, lineId, accountId, openItemId };
}
