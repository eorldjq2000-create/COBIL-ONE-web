import { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { MasterActionInput, MasterActionResult } from './types';

export async function executeMasterAction(
  client: PoolClient,
  companyId: string,
  memberId: string,
  input: MasterActionInput
): Promise<MasterActionResult> {
  switch (input.action) {
    case 'DEACTIVATE_ITEM': {
      if (!input.item_id) throw new HttpError(400, 'ITEM_ID_REQUIRED', '품목 ID가 필요합니다');
      const stockRes = await client.query(
        `SELECT COALESCE(SUM(on_hand), 0) as total_on_hand
         FROM app.stock_balance WHERE company_id = $1 AND item_id = $2`,
        [companyId, input.item_id]
      );
      const totalOnHand = Number(stockRes.rows[0]?.total_on_hand || 0);
      if (totalOnHand > 0) {
        throw new HttpError(409, 'ITEM_HAS_STOCK', '현재고가 존재하는 품목은 비활성화할 수 없습니다');
      }
      await client.query(
        `UPDATE app.item
         SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = '비활성화',
             row_version = row_version + 1, updated_at = clock_timestamp()
         WHERE company_id = $2 AND id = $3 AND cancelled_at IS NULL`,
        [memberId, companyId, input.item_id]
      );
      return { action: input.action, success: true, data: { item_id: input.item_id } };
    }

    case 'DEACTIVATE_PARTY': {
      if (!input.party_id) throw new HttpError(400, 'PARTY_ID_REQUIRED', '거래처 ID가 필요합니다');
      const poRes = await client.query(
        `SELECT COUNT(*) as open_orders FROM app.purchase_order
         WHERE company_id = $1 AND supplier_id = $2
           AND status NOT IN ('FULFILLED', 'CANCELLED') AND cancelled_at IS NULL`,
        [companyId, input.party_id]
      );
      const openCount = Number(poRes.rows[0]?.open_orders || 0);
      if (openCount > 0) {
        throw new HttpError(409, 'PARTY_HAS_OPEN_ORDERS', '진행 중인 주문이 있는 거래처는 비활성화할 수 없습니다');
      }
      await client.query(
        `UPDATE app.party
         SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = '비활성화',
             row_version = row_version + 1, updated_at = clock_timestamp()
         WHERE company_id = $2 AND id = $3 AND cancelled_at IS NULL`,
        [memberId, companyId, input.party_id]
      );
      return { action: input.action, success: true, data: { party_id: input.party_id } };
    }

    case 'CHECK_UOM_CONVERSION': {
      if (!input.uom_conversion) throw new HttpError(400, 'UOM_PARAMS_REQUIRED', '단위 환산 정보가 필요합니다');
      const { from_uom_id, to_uom_id, quantity } = input.uom_conversion;
      const convRes = await client.query(
        `SELECT numerator, denominator FROM app.uom_conversion
         WHERE company_id = $1 AND from_uom_id = $2 AND to_uom_id = $3 AND cancelled_at IS NULL`,
        [companyId, from_uom_id, to_uom_id]
      );
      if (convRes.rows.length === 0) {
        throw new HttpError(404, 'UOM_CONVERSION_NOT_FOUND', '단위 환산 정의를 찾을 수 없습니다');
      }
      const { numerator, denominator } = convRes.rows[0];
      const den = Number(denominator);
      if (den === 0) throw new HttpError(400, 'DIVISION_BY_ZERO', '환산 분모는 0일 수 없습니다');
      const converted = (quantity * Number(numerator)) / den;
      return { action: input.action, success: true, data: { from_uom_id, to_uom_id, original_quantity: quantity, converted_quantity: converted } };
    }

    case 'BATCH_UPDATE_LOCATIONS': {
      const locations = input.locations || [];
      if (locations.length === 0) throw new HttpError(400, 'NO_LOCATIONS', '수정할 위치 목록이 비어 있습니다');
      for (const loc of locations) {
        await client.query(
          `UPDATE app.stock_location
           SET name = COALESCE($1, name), location_type = COALESCE($2, location_type),
               row_version = row_version + 1, updated_at = clock_timestamp()
           WHERE company_id = $3 AND id = $4 AND cancelled_at IS NULL`,
          [loc.name || null, loc.location_type || null, companyId, loc.id]
        );
      }
      return { action: input.action, success: true, data: { updated_count: locations.length } };
    }

    default:
      throw new HttpError(400, 'UNKNOWN_MASTER_ACTION', '지원하지 않는 마스터 작업입니다');
  }
}
