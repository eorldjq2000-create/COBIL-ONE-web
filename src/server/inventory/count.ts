import { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '@/server/http/errors';
import type { CountLinesSaveInput, CountSubmitResult } from './types';

export async function saveCountLines(
  client: PoolClient,
  companyId: string,
  countId: string,
  input: CountLinesSaveInput
): Promise<{ count_id: string; saved_lines: number }> {
  const countRes = await client.query(
    `SELECT id, status, warehouse_id FROM app.inventory_count
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR UPDATE`,
    [companyId, countId]
  );
  if (countRes.rows.length === 0) {
    throw new HttpError(404, 'COUNT_NOT_FOUND', '실사 문서를 찾을 수 없습니다');
  }
  const countDoc = countRes.rows[0];
  if (countDoc.status !== 'DRAFT') {
    throw new HttpError(409, 'COUNT_NOT_DRAFT', '실사 진행 중이거나 마감된 실사는 행을 수정할 수 없습니다');
  }

  for (const line of input.lines) {
    const itemRes = await client.query(
      `SELECT id FROM app.item WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, line.item_id]
    );
    if (itemRes.rows.length === 0) {
      throw new HttpError(404, 'ITEM_NOT_FOUND', '품목을 찾을 수 없습니다');
    }

    const locRes = await client.query(
      `SELECT id, warehouse_id FROM app.stock_location WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, line.location_id]
    );
    if (locRes.rows.length === 0) {
      throw new HttpError(404, 'LOCATION_NOT_FOUND', '위치를 찾을 수 없습니다');
    }

    // 시스템 현재고 조회
    const balRes = await client.query(
      `SELECT COALESCE(SUM(on_hand), 0) as sys_qty
       FROM app.stock_balance
       WHERE company_id = $1 AND item_id = $2 AND location_id = $3
         AND (lot_id = $4 OR ($4 IS NULL AND lot_id IS NULL))`,
      [companyId, line.item_id, line.location_id, line.lot_id || null]
    );
    const systemQty = Number(balRes.rows[0]?.sys_qty || 0);

    await client.query(
      `INSERT INTO app.inventory_count_line (
        id, company_id, inventory_count_id, item_id, location_id, lot_id,
        system_quantity, counted_quantity
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (company_id, inventory_count_id, item_id, location_id, lot_id)
      DO UPDATE SET
        counted_quantity = EXCLUDED.counted_quantity,
        system_quantity = EXCLUDED.system_quantity,
        updated_at = clock_timestamp()`,
      [
        crypto.randomUUID(),
        companyId,
        countId,
        line.item_id,
        line.location_id,
        line.lot_id || null,
        systemQty,
        line.counted_quantity,
      ]
    );
  }

  return { count_id: countId, saved_lines: input.lines.length };
}

export async function submitCount(
  client: PoolClient,
  companyId: string,
  countId: string
): Promise<CountSubmitResult> {
  const countRes = await client.query(
    `SELECT id, document_no, status, row_version
     FROM app.inventory_count
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR UPDATE`,
    [companyId, countId]
  );
  if (countRes.rows.length === 0) {
    throw new HttpError(404, 'COUNT_NOT_FOUND', '실사 문서를 찾을 수 없습니다');
  }
  const countDoc = countRes.rows[0];
  if (countDoc.status !== 'DRAFT') {
    throw new HttpError(409, 'COUNT_NOT_DRAFT', 'DRAFT 상태의 실사만 상신할 수 있습니다');
  }

  const statRes = await client.query(
    `SELECT COUNT(*) as line_count,
            COALESCE(SUM(system_quantity), 0) as total_sys,
            COALESCE(SUM(counted_quantity), 0) as total_counted
     FROM app.inventory_count_line
     WHERE company_id = $1 AND inventory_count_id = $2`,
    [companyId, countId]
  );
  const totalLines = Number(statRes.rows[0]?.line_count || 0);
  if (totalLines === 0) {
    throw new HttpError(400, 'COUNT_EMPTY', '실사 행이 존재하지 않아 상신할 수 없습니다');
  }

  await client.query(
    `UPDATE app.inventory_count
     SET status = 'COUNTING', row_version = row_version + 1, updated_at = clock_timestamp()
     WHERE id = $1`,
    [countId]
  );

  return {
    count_id: countId,
    document_no: countDoc.document_no,
    status: 'COUNTING',
    total_lines: totalLines,
    total_system_qty: Number(statRes.rows[0]?.total_sys || 0),
    total_counted_qty: Number(statRes.rows[0]?.total_counted || 0),
  };
}
