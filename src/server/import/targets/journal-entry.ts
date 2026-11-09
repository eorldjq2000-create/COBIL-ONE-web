import type { ImportTarget } from './types';

export const journalEntryTarget: ImportTarget = {
  type: 'journal_entry',
  table: 'app.journal_entry',
  sourceKeyField: 'posting_date',
  fields: {
    posting_date: { required: true, pattern: /^\d{4}-\d{2}-\d{2}$/ },
    description: { required: true, maxLength: 500 },
    account_code: { required: true, maxLength: 50 },
    base_debit_amount: { required: false },
    base_credit_amount: { required: false },
    memo: { required: false, maxLength: 500 },
  },

  async validateRow(client, companyId, normalized) {
    const errors: string[] = [];
    const deb = String(normalized.base_debit_amount || '0').trim();
    const cred = String(normalized.base_credit_amount || '0').trim();

    if (!/^\d+$/.test(deb) || !/^\d+$/.test(cred)) {
      errors.push('INVALID_AMOUNT_FORMAT');
    } else {
      const d = BigInt(deb);
      const c = BigInt(cred);
      if ((d > BigInt(0)) === (c > BigInt(0))) {
        errors.push('ONE_SIDE_AMOUNT_REQUIRED');
      }
      normalized.base_debit_amount = deb;
      normalized.base_credit_amount = cred;
    }

    const code = String(normalized.account_code || '').trim();
    if (!code) {
      errors.push('ACCOUNT_CODE_REQUIRED');
    } else {
      const res = await client.query(
        `SELECT id FROM app.account WHERE company_id = $1 AND code = $2 AND status = 'ACTIVE' AND cancelled_at IS NULL LIMIT 1`,
        [companyId, code]
      );
      if (res.rowCount === 0) {
        errors.push('ACCOUNT_NOT_FOUND');
      } else {
        normalized.account_id = res.rows[0].id;
      }
    }

    return errors;
  },

  async insert(client, companyId, memberId, normalized) {
    const id = (await client.query(`SELECT app.uuidv7() AS id`)).rows[0].id;
    await client.query(
      `INSERT INTO app.journal_entry (
         id, company_id, document_no, posting_date, description, status,
         source_type, created_by, updated_by
       ) VALUES (
         $1, $2, 'IMP-' || substr($1::text, 1, 8), $3, $4, 'DRAFT',
         'IMPORT', $5, $5
       )`,
      [id, companyId, normalized.posting_date, normalized.description, memberId]
    );

    if (normalized.account_id) {
      await client.query(
        `INSERT INTO app.journal_line (
           id, company_id, journal_entry_id, line_no, account_id,
           base_debit_amount, base_credit_amount, memo, created_by, updated_by
         ) VALUES (
           app.uuidv7(), $1, $2, 1, $3, $4, $5, $6, $7, $7
         )`,
        [
          companyId,
          id,
          normalized.account_id,
          normalized.base_debit_amount || '0',
          normalized.base_credit_amount || '0',
          normalized.memo || null,
          memberId,
        ]
      );
    }
    return id;
  },

  async cancel(client, companyId, memberId, targetId, reason) {
    await client.query(
      `UPDATE app.journal_entry
       SET cancelled_at = clock_timestamp(),
           cancelled_by = $1,
           cancel_reason = $2,
           updated_at = clock_timestamp(),
           updated_by = $1
       WHERE company_id = $3 AND id = $4`,
      [memberId, reason, companyId, targetId]
    );
  },
};
