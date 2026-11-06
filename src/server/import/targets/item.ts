import type { ImportTarget } from './types';

export const itemTarget: ImportTarget = {
  type: 'item',
  table: 'app.item',
  sourceKeyField: 'sku',
  fields: {
    sku: { required: true, maxLength: 64 },
    name: { required: true, maxLength: 200 },
    base_uom_code: { required: true },
    tracking_type: { required: false },
  },

  async validateRow(client, companyId, normalized) {
    const errors: string[] = [];

    // tracking_type 검증 및 기본값 설정
    const tracking = normalized.tracking_type
      ? String(normalized.tracking_type).trim().toUpperCase()
      : 'NONE';
    if (!['NONE', 'LOT', 'SERIAL'].includes(tracking)) {
      errors.push('INVALID_TRACKING_TYPE');
    } else {
      normalized.tracking_type = tracking;
    }

    // base_uom_code 확인 및 base_uom_id 매핑
    const uomCode = normalized.base_uom_code
      ? String(normalized.base_uom_code).trim()
      : '';
    if (uomCode) {
      const res = await client.query(
        `SELECT id FROM app.uom WHERE company_id = $1 AND code = $2 AND cancelled_at IS NULL LIMIT 1`,
        [companyId, uomCode]
      );
      if (res.rowCount === 0) {
        errors.push('UOM_NOT_FOUND');
      } else {
        normalized.base_uom_id = res.rows[0].id;
      }
    }

    return errors;
  },

  async insert(client, companyId, memberId, normalized) {
    const res = await client.query(
      `INSERT INTO app.item (
         id, company_id, sku, name, base_uom_id,
         tracking_type, status, created_by, updated_by
       ) VALUES (
         app.uuidv7(), $1, $2, $3, $4, $5, 'ACTIVE', $6, $6
       ) RETURNING id`,
      [
        companyId,
        normalized.sku,
        normalized.name,
        normalized.base_uom_id,
        normalized.tracking_type || 'NONE',
        memberId,
      ]
    );
    return res.rows[0].id;
  },

  async cancel(client, companyId, memberId, targetId, reason) {
    await client.query(
      `UPDATE app.item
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
