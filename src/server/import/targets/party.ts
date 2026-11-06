import type { ImportTarget } from './types';

export const partyTarget: ImportTarget = {
  type: 'party',
  table: 'app.party',
  sourceKeyField: 'party_code',
  fields: {
    party_code: { required: true, maxLength: 50 },
    legal_name: { required: true, maxLength: 200 },
    trade_name: { required: false },
    tax_number: { required: false },
  },

  async validateRow(_client, _companyId, normalized) {
    const errors: string[] = [];

    // legal_name 기반 normalized_name 생성
    if (normalized.legal_name) {
      normalized.normalized_name = String(normalized.legal_name)
        .replace(/\s+/g, '')
        .toLowerCase();
    }

    // tax_number 검증 (선택, 하이픈 제거 뒤 10자리 숫자)
    if (normalized.tax_number !== undefined && normalized.tax_number !== null) {
      const rawTax = String(normalized.tax_number).trim();
      if (rawTax.length > 0) {
        const cleaned = rawTax.replace(/-/g, '');
        if (!/^\d{10}$/.test(cleaned)) {
          errors.push('INVALID_TAX_NUMBER');
        } else {
          normalized.tax_number = cleaned;
        }
      } else {
        normalized.tax_number = null;
      }
    }

    return errors;
  },

  async insert(client, companyId, memberId, normalized) {
    const res = await client.query(
      `INSERT INTO app.party (
         id, company_id, party_code, legal_name, trade_name,
         normalized_name, tax_number, status, created_by, updated_by
       ) VALUES (
         app.uuidv7(), $1, $2, $3, $4, $5, $6, 'ACTIVE', $7, $7
       ) RETURNING id`,
      [
        companyId,
        normalized.party_code,
        normalized.legal_name,
        normalized.trade_name || null,
        normalized.normalized_name || '',
        normalized.tax_number || null,
        memberId,
      ]
    );
    return res.rows[0].id;
  },

  async cancel(client, companyId, memberId, targetId, reason) {
    await client.query(
      `UPDATE app.party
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
