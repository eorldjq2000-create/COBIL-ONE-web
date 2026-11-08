import { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo, DocumentType } from '@/server/db/documentNo';
import type { MovementType, StockMovementResult } from './types';

export interface PostMovementParams {
  item_id: string;
  from_location_id?: string | null;
  to_location_id?: string | null;
  quantity: number;
  unit_price?: number;
  movement_date?: string | null;
  movement_type: MovementType;
  source_type: string;
  source_id?: string | null;
  lot_id?: string | null;
  serial_id?: string | null;
  idempotency_key?: string | null;
  correction_of_id?: string | null;
  notes?: string | null;
  document_prefix?: DocumentType;
}

export async function postStockMovement(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  params: PostMovementParams
): Promise<StockMovementResult> {
  const {
    item_id,
    from_location_id = null,
    to_location_id = null,
    quantity,
    unit_price = 0,
    movement_date,
    movement_type,
    source_type,
    source_id,
    lot_id = null,
    serial_id = null,
    idempotency_key,
    correction_of_id = null,
  } = params;

  if (quantity <= 0) {
    throw new HttpError(400, 'INVALID_QUANTITY', '수량은 0보다 커야 합니다');
  }
  if (!from_location_id && !to_location_id) {
    throw new HttpError(400, 'LOCATION_REQUIRED', '출고 또는 입고 위치가 지정되어야 합니다');
  }
  if (from_location_id && to_location_id && from_location_id === to_location_id) {
    throw new HttpError(400, 'SAME_LOCATION', '출고 위치와 입고 위치가 동일할 수 없습니다');
  }

  // 1. 품목 유효성 확인
  const itemRes = await client.query(
    `SELECT id, name, tracking_type FROM app.item
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR SHARE`,
    [companyId, item_id]
  );
  if (itemRes.rows.length === 0) {
    throw new HttpError(404, 'ITEM_NOT_FOUND', '품목을 찾을 수 없습니다');
  }

  // 2. 위치 데드락 방지 정렬 잠금
  const locIds = [from_location_id, to_location_id].filter(Boolean) as string[];
  const sortedLocIds = [...new Set(locIds)].sort();
  if (sortedLocIds.length > 0) {
    const locRes = await client.query(
      `SELECT id, warehouse_id FROM app.stock_location
       WHERE company_id = $1 AND id = ANY($2::uuid[]) AND cancelled_at IS NULL
       ORDER BY id FOR UPDATE`,
      [companyId, sortedLocIds]
    );
    if (locRes.rows.length !== sortedLocIds.length) {
      throw new HttpError(404, 'LOCATION_NOT_FOUND', '유효하지 않은 위치가 포함되어 있습니다');
    }
  }

  // 3. LOT 필수 검증
  const item = itemRes.rows[0];
  if (item.tracking_type === 'LOT' && !lot_id) {
    throw new HttpError(400, 'LOT_REQUIRED', 'LOT 추적이 필요한 품목입니다');
  }

  const mDate = movement_date || todayKst();
  const docPrefix: DocumentType = params.document_prefix || (movement_type === 'RECEIPT' ? 'RCV' : 'MOV');
  const movementNo = await nextDocumentNo(client, docPrefix, null, mDate);
  const amountKrw = Math.round(quantity * unit_price);
  const mId = crypto.randomUUID();
  const mKey = idempotency_key || `idem-${crypto.randomUUID()}`;
  const effectiveSourceId = source_id || mId;

  // 4. stock_movement: PENDING 상태로 생성 -> allocation 등록 -> POSTED로 확정
  try {
    await client.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, to_location_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status,
        idempotency_key, correction_of_id
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14, 'PENDING',
        $15, $16
      )`,
      [
        mId,
        companyId,
        branchId,
        movementNo,
        item_id,
        from_location_id,
        to_location_id,
        quantity,
        unit_price,
        amountKrw,
        mDate,
        movement_type,
        source_type,
        effectiveSourceId,
        mKey,
        correction_of_id,
      ]
    );

    // 5. LOT / 시리얼 배분 등록 (PENDING 상태에서만 등록 가능)
    if (lot_id || serial_id) {
      await client.query(
        `INSERT INTO app.stock_movement_allocation (
          id, company_id, stock_movement_id, lot_id, serial_id, quantity
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), companyId, mId, lot_id, serial_id, quantity]
      );
    }

    // 6. POSTED로 전이 -> DB 트리거가 balance 갱신 및 잠금 검증 수행
    const updateRes = await client.query(
      `UPDATE app.stock_movement
       SET status = 'POSTED', updated_at = clock_timestamp()
       WHERE id = $1
       RETURNING id, movement_no, item_id, from_location_id, to_location_id, quantity, status`,
      [mId]
    );

    const row = updateRes.rows[0];
    return {
      id: row.id,
      movement_no: row.movement_no,
      item_id: row.item_id,
      from_location_id: row.from_location_id,
      to_location_id: row.to_location_id,
      quantity: Number(row.quantity),
      raw_quantity: String(row.quantity),
      status: row.status,
    };
  } catch (err: any) {
    if (err?.code === '23505' && err?.constraint?.includes('idempotency_key')) {
      throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', '이미 처리된 요청 키입니다');
    }
    if (err?.message?.includes('음수 재고는 허용되지 않습니다')) {
      throw new HttpError(409, 'INSUFFICIENT_STOCK', err.message);
    }
    throw err;
  }
}
