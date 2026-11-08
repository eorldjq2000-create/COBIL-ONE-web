import type { FinanceEnv } from './w4_f_env';

export function journalBody(env: FinanceEnv, date = '2026-11-09') {
  return {
    header: { posting_date: date, description: 'W4 manual journal' },
    lines: [
      { account_id: env.accounts.cashId, base_debit_amount: '1100', base_credit_amount: '0' },
      { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: '1000' },
      { account_id: env.accounts.vatId, base_debit_amount: '0', base_credit_amount: '100' },
    ],
  };
}

export async function savedJournal(env: FinanceEnv, id: string) {
  const result = await env.admin.query(`SELECT j.id,j.status,j.row_version,j.reversal_of_id,
      j.posting_date::text,j.description,j.document_no,
      (SELECT jsonb_agg(jsonb_build_object('account_id',l.account_id,
        'debit',l.base_debit_amount::text,'credit',l.base_credit_amount::text)
        ORDER BY l.line_no) FROM app.journal_line l
        WHERE l.company_id=j.company_id AND l.journal_entry_id=j.id AND l.cancelled_at IS NULL) AS lines
    FROM app.journal_entry j WHERE j.company_id=$1 AND j.id=$2`, [env.seed.companyAId, id]);
  return result.rows[0];
}
