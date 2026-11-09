import type { ImportTarget } from './types';
import { postStockMovement } from '@/server/inventory/posting';
import { todayKst } from '@/server/time/kstDate';

export const stockMovementTarget: ImportTarget = {
  type: 'stock_movement',
  table: 'app.stock_movement',
  sourceKeyField: 'sku',
  fields: {
    sku: { required: true, maxLength: 64 },
    quantity: { required: true },
    location_code: { required: true, maxLength: 50 },
    movement_type: { required: false },
    movement_date: { required: false },
    lot_no: { required: false },
  },

  async validateRow(client, companyId, normalized) {
    const errors: string[] = [];
    const qty = Number(normalized.quantity);
    if (isNaN(qty) || qty <= 0) {
      errors.push('INVALID_QUANTITY');
    } else {
      normalized.quantity = qty;
    }

    const sku = String(normalized.sku || '').trim();
    const itemRes = await client.query(
      `SELECT id, tracking_type FROM app.item
       WHERE company_id = $1 AND sku = $2 AND cancelled_at IS NULL LIMIT 1`,
      [companyId, sku]
    );
    if (itemRes.rowCount === 0) {
      errors.push('ITEM_NOT_FOUND');
    } else {
      normalized.item_id = itemRes.rows[0].id;
      if (itemRes.rows[0].tracking_type === 'LOT' && !normalized.lot_no) {
        errors.push('LOT_REQUIRED');
      }
    }

    const locCode = String(normalized.location_code || '').trim();
    const locRes = await client.query(
      `SELECT id FROM app.stock_location
       WHERE company_id = $1 AND code = $2 AND cancelled_at IS NULL LIMIT 1`,
      [companyId, locCode]
    );
    if (locRes.rowCount === 0) {
      errors.push('LOCATION_NOT_FOUND');
    } else {
      normalized.to_location_id = locRes.rows[0].id;
    }

    if (normalized.lot_no && normalized.item_id) {
      const lotRes = await client.query(
        `SELECT id FROM app.inventory_lot
         WHERE company_id = $1 AND item_id = $2 AND lot_no = $3 LIMIT 1`,
        [companyId, normalized.item_id, String(normalized.lot_no).trim()]
      );
      if (lotRes.rowCount && lotRes.rowCount > 0) {
        normalized.lot_id = lotRes.rows[0].id;
      }
    }

    return errors;
  },

  async insert(client, companyId, memberId, normalized) {
    const mType = normalized.movement_type === 'ISSUE' ? 'ISSUE' : 'RECEIPT';
    const move = await postStockMovement(client, companyId, null, {
      item_id: normalized.item_id,
      to_location_id: mType === 'RECEIPT' ? normalized.to_location_id : null,
      from_location_id: mType === 'ISSUE' ? normalized.to_location_id : null,
      quantity: normalized.quantity,
      unit_price: Number(normalized.unit_price || 0),
      movement_date: normalized.movement_date || todayKst(),
      movement_type: mType,
      source_type: 'IMPORT',
      source_id: memberId || undefined,
      lot_id: normalized.lot_id || null,
      idempotency_key: normalized.idempotency_key || undefined,
    });
    return move.id;
  },

  async cancel(client, companyId, memberId, targetId, reason) {
    const moveRes = await client.query(
      `SELECT id, item_id, from_location_id, to_location_id, quantity, unit_price
       FROM app.stock_movement WHERE company_id = $1 AND id = $2`,
      [companyId, targetId]
    );
    if (moveRes.rowCount && moveRes.rowCount > 0) {
      const orig = moveRes.rows[0];
      await postStockMovement(client, companyId, null, {
        item_id: orig.item_id,
        from_location_id: orig.to_location_id,
        to_location_id: orig.from_location_id,
        quantity: Number(orig.quantity),
        unit_price: Number(orig.unit_price),
        movement_type: 'ADJUSTMENT',
        source_type: 'IMPORT_CANCEL',
        source_id: targetId,
        correction_of_id: targetId,
        notes: reason,
      });
    }
  },
};
