import type { PoolClient } from 'pg';
import type { RoundingMode } from '@/server/finance/tax';
import type { BatchResult } from './calcBatch';
import { scopeValues, type ValuationScope } from './schema';

export const RUN_COLUMNS = `id,company_id,branch_id,tax_unit_id,from_date::text,through_date::text,
  status,rounding,rows_written::text,summary,created_at,updated_at,row_version::text`;

export async function persist(client: PoolClient, scope: ValuationScope, fromDate: string,
  memberId: string, rounding: RoundingMode, result: BatchResult) {
  const throughDate = result.rows.at(-1)?.movement.movement_date ?? fromDate;
  const header = await client.query(`INSERT INTO app.inventory_valuation_run
    (company_id,branch_id,tax_unit_id,from_date,through_date,rounding,rows_written,summary,created_by,updated_by)
    VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,$8)
    ON CONFLICT (company_id,branch_id,tax_unit_id,from_date) DO UPDATE
      SET through_date=excluded.through_date,rounding=excluded.rounding,summary=excluded.summary,updated_by=excluded.updated_by
    RETURNING id`, [...scopeValues(scope), fromDate, throughDate, rounding, JSON.stringify(result.summary), memberId]);
  const runId: string = header.rows[0].id;
  let rowsWritten = 0;
  for (const row of result.rows) {
    const written = await client.query(`INSERT INTO app.inventory_valuation_layer
      (company_id,branch_id,tax_unit_id,valuation_run_id,stock_movement_id,item_id,quantity,
       unit_cost_krw,total_cost_krw,method,balance_quantity,balance_value_krw,average_cost_krw,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'MOVING_AVERAGE',$10,$11,$12,$13,$13)
      ON CONFLICT (company_id,stock_movement_id) WHERE method='MOVING_AVERAGE' AND correction_of_id IS NULL
      DO UPDATE SET valuation_run_id=excluded.valuation_run_id,quantity=excluded.quantity,
        unit_cost_krw=excluded.unit_cost_krw,total_cost_krw=excluded.total_cost_krw,
        balance_quantity=excluded.balance_quantity,balance_value_krw=excluded.balance_value_krw,
        average_cost_krw=excluded.average_cost_krw,updated_by=excluded.updated_by`,
    [...scopeValues(scope), runId, row.movement.id, row.movement.item_id, row.quantity, row.unitCost,
      row.totalCost, row.balance.quantity, row.balance.valueKrw.toString(), row.balance.averageCost, memberId]);
    rowsWritten += written.rowCount ?? 0;
  }
  const final = await client.query(`UPDATE app.inventory_valuation_run SET rows_written=$3
    WHERE company_id=$1 AND id=$2 RETURNING ${RUN_COLUMNS}`, [scope.companyId, runId, rowsWritten]);
  return { run: final.rows[0], rows_written: rowsWritten, summary: result.summary };
}
