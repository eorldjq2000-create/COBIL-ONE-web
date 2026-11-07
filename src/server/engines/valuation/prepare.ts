import type { PoolClient } from 'pg';
import type { RoundingMode } from '@/server/finance/tax';
import { HttpError } from '@/server/http/errors';
import type { ValuationState } from './calc';
import type { Movement } from './calcBatch';
import { scopeValues, type ValuationScope } from './schema';

export async function lockScope(client: PoolClient, scope: ValuationScope, fromDate: string) {
  const locked = await client.query(
    `SELECT pg_try_advisory_xact_lock(hashtextextended($1 || ':valuation',0)) AS acquired`, [scope.companyId]);
  if (!locked.rows[0].acquired) throw new HttpError(409, 'VALUATION_BUSY', '재고 평가 관련 작업이 진행 중입니다');
  if (scope.taxUnitId) {
    const unit = await client.query(`SELECT id FROM app.tax_unit
      WHERE company_id=$1 AND id=$2 AND status='ACTIVE' FOR SHARE NOWAIT`, [scope.companyId, scope.taxUnitId]);
    if (!unit.rowCount) throw new HttpError(400, 'INVALID_TAX_UNIT', '유효한 사업장을 지정해야 합니다');
  }
  const values = [...scopeValues(scope), fromDate];
  const closing = await client.query(`SELECT id FROM app.module_closing_lock
    WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
      AND (tax_unit_id IS NULL OR tax_unit_id=$3::uuid) AND module_type='INVENTORY'
      AND is_locked AND cancelled_at IS NULL
      AND $4::date < (date_trunc('month',lock_year_month)+interval '1 month')::date FOR SHARE NOWAIT`, values);
  if (closing.rowCount) throw new HttpError(409, 'VALUATION_CLOSED', '마감된 기간은 다시 계산할 수 없습니다');
  const runs = await client.query(`SELECT id,status FROM app.inventory_valuation_run
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
      AND tax_unit_id IS NOT DISTINCT FROM $3::uuid AND through_date >= $4::date FOR UPDATE NOWAIT`, values);
  if (runs.rows.some(row => row.status !== 'CALCULATED')) {
    throw new HttpError(409, 'VALUATION_FINALIZED', '확정된 평가 결과는 다시 계산할 수 없습니다');
  }
}

export async function readRounding(client: PoolClient, companyId: string): Promise<RoundingMode> {
  const settings = await client.query(`SELECT value FROM app.company_setting
    WHERE company_id=$1 AND branch_id IS NULL AND tax_unit_id IS NULL
      AND setting_key='valuation_rounding' AND cancelled_at IS NULL
      AND effective_from<=clock_timestamp() AND (effective_to IS NULL OR effective_to>clock_timestamp())
    ORDER BY effective_from DESC LIMIT 1`, [companyId]);
  if (!settings.rowCount) return 'ROUND';
  const raw: unknown = settings.rows[0].value;
  const value = typeof raw === 'string' ? raw : raw && typeof raw === 'object' && 'rounding' in raw ? raw.rounding : null;
  const mode = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (mode === 'ROUND' || mode === 'FLOOR' || mode === 'CEIL') return mode;
  throw new HttpError(409, 'INVALID_VALUATION_ROUNDING', '재고 평가 반올림 설정을 확인해야 합니다');
}

export async function readInput(client: PoolClient, scope: ValuationScope, fromDate: string) {
  const values = [...scopeValues(scope), fromDate];
  const missing = await client.query(`SELECT m.id FROM app.stock_movement m
    WHERE m.company_id=$1 AND m.branch_id IS NOT DISTINCT FROM $2::uuid
      AND m.tax_unit_id IS NOT DISTINCT FROM $3::uuid AND m.status='POSTED' AND m.movement_date<$4::date
      AND NOT EXISTS (SELECT 1 FROM app.inventory_valuation_layer l
        WHERE l.company_id=m.company_id AND l.stock_movement_id=m.id AND l.method='MOVING_AVERAGE'
          AND l.correction_of_id IS NULL AND l.valuation_run_id IS NOT NULL AND l.cancelled_at IS NULL)
    LIMIT 1`, values);
  if (missing.rowCount) throw new HttpError(409, 'VALUATION_OPENING_REQUIRED', '이전 기간의 재고 평가가 먼저 필요합니다');
  const previous = await client.query(`SELECT DISTINCT ON (m.item_id) m.item_id,
      l.balance_quantity::text quantity,l.balance_value_krw::text value,l.average_cost_krw::text average
    FROM app.stock_movement m JOIN app.inventory_valuation_layer l
      ON l.company_id=m.company_id AND l.stock_movement_id=m.id
    WHERE m.company_id=$1 AND m.branch_id IS NOT DISTINCT FROM $2::uuid
      AND m.tax_unit_id IS NOT DISTINCT FROM $3::uuid AND m.status='POSTED' AND m.movement_date<$4::date
      AND l.method='MOVING_AVERAGE' AND l.correction_of_id IS NULL AND l.valuation_run_id IS NOT NULL
      AND l.cancelled_at IS NULL ORDER BY m.item_id,m.movement_date DESC,m.created_at DESC,m.id DESC`, values);
  const opening = new Map<string, ValuationState>(previous.rows.map(row => [row.item_id,
    { quantity: row.quantity, valueKrw: BigInt(row.value), averageCost: row.average }]));
  // NOWAIT avoids a lock-order deadlock with a posting that already holds a movement row.
  const movements = await client.query<Movement>(`SELECT id,item_id,movement_date::text,
      quantity::text,amount_krw::text,from_location_id,to_location_id FROM app.stock_movement
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid AND tax_unit_id IS NOT DISTINCT FROM $3::uuid
      AND status='POSTED' AND movement_date >= $4::date ORDER BY movement_date,created_at,id FOR UPDATE NOWAIT`, values);
  return { opening, movements: movements.rows };
}
