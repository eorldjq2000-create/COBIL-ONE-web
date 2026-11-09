import { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { postStockMovement } from './posting';
import type { CountPostInput, CountPostResult } from './types';

export async function postCountAdjustment(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  memberId: string,
  countId: string,
  input: CountPostInput
): Promise<CountPostResult> {
  const countRes = await client.query(
    `SELECT id, status, warehouse_id, created_by, document_no
     FROM app.inventory_count
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR UPDATE`,
    [companyId, countId]
  );
  if (countRes.rows.length === 0) {
    throw new HttpError(404, 'COUNT_NOT_FOUND', '실사 문서를 찾을 수 없습니다');
  }
  const countDoc = countRes.rows[0];

  // 이미 반영 완료된 경우 멱등 성공 반환
  if (countDoc.status === 'POSTED') {
    return {
      count_id: countId,
      status: 'POSTED',
      adjustments_count: 0,
      movements: [],
    };
  }

  // CFO 2차 승인 및 결재 인스턴스 검증
  if (countDoc.status !== 'APPROVED') {
    if (!input.approval_instance_id) {
      throw new HttpError(403, 'CFO_APPROVAL_REQUIRED', '실사 조정을 반영하려면 CFO 2차 승인이 필요합니다');
    }

    const apprRes = await client.query(
      `SELECT id, status, requester_id
       FROM app.approval_instance
       WHERE company_id = $1 AND id = $2 AND document_id = $3`,
      [companyId, input.approval_instance_id, countId]
    );
    if (apprRes.rows.length === 0) {
      throw new HttpError(403, 'APPROVAL_INSTANCE_NOT_FOUND', '유효한 결재 인스턴스를 찾을 수 없습니다');
    }
    const appDoc = apprRes.rows[0];
    if (appDoc.status !== 'APPROVED') {
      throw new HttpError(403, 'CFO_APPROVAL_REQUIRED', '승인되지 않은 결재 인스턴스입니다');
    }

    // 기안자 자기 승인 금지 검사
    const actRes = await client.query(
      `SELECT actor_id, action FROM app.approval_action
       WHERE company_id = $1 AND approval_instance_id = $2 AND action = 'APPROVE'
       ORDER BY occurred_at DESC LIMIT 1`,
      [companyId, input.approval_instance_id]
    );
    if (actRes.rows.length > 0 && actRes.rows[0].actor_id === appDoc.requester_id) {
      throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN', '기안자 본인은 결재를 승인할 수 없습니다');
    }
  }

  // 실사 행별 재고 차이 산출 및 수불 단일 경계 반영
  const linesRes = await client.query(
    `SELECT id, item_id, location_id, lot_id, system_quantity, counted_quantity
     FROM app.inventory_count_line
     WHERE company_id = $1 AND inventory_count_id = $2`,
    [companyId, countId]
  );

  const movements: string[] = [];
  let adjCount = 0;

  for (let idx = 0; idx < linesRes.rows.length; idx++) {
    const line = linesRes.rows[idx];
    if (line.counted_quantity === null || line.counted_quantity === undefined) continue;

    const sysQty = Number(line.system_quantity);
    const cntQty = Number(line.counted_quantity);
    const diff = cntQty - sysQty;

    if (diff === 0) continue;

    const lineKey = input.idempotency_key
      ? `${input.idempotency_key}-adj-${idx}`
      : `cnt-adj-${countId}-${idx}`;

    if (diff > 0) {
      // 실사가 더 많음 -> 입고 조정
      const move = await postStockMovement(client, companyId, branchId, {
        item_id: line.item_id,
        to_location_id: line.location_id,
        quantity: diff,
        movement_type: 'ADJUSTMENT',
        source_type: 'INVENTORY_COUNT',
        source_id: countId,
        lot_id: line.lot_id,
        idempotency_key: lineKey,
        notes: `실사 조정 (초과 ${diff})`,
      });
      movements.push(move.id);
      adjCount++;
    } else {
      // 실사가 더 적음 -> 출고 조정
      const absDiff = Math.abs(diff);
      const move = await postStockMovement(client, companyId, branchId, {
        item_id: line.item_id,
        from_location_id: line.location_id,
        quantity: absDiff,
        movement_type: 'ADJUSTMENT',
        source_type: 'INVENTORY_COUNT',
        source_id: countId,
        lot_id: line.lot_id,
        idempotency_key: lineKey,
        notes: `실사 조정 (부족 ${absDiff})`,
      });
      movements.push(move.id);
      adjCount++;
    }
  }

  // 실사 문서 상태를 POSTED로 확정
  await client.query(
    `UPDATE app.inventory_count
     SET status = 'POSTED', row_version = row_version + 1, updated_at = clock_timestamp()
     WHERE id = $1`,
    [countId]
  );

  return {
    count_id: countId,
    status: 'POSTED',
    adjustments_count: adjCount,
    movements,
  };
}
