import type { PoolClient } from 'pg';
import type { MrpRequirement } from './types';
import { ALGORITHM_VERSION } from './calc';

export async function saveResult(client: PoolClient, data: {
  company: string; branch: string | null; planId: string; key: string;
  previousId: string | null; version: number; basisAt: Date;
  horizonStart: string; horizonEnd: string; snapshot: unknown;
  requirements: MrpRequirement[]; total: string;
}) {
  const inserted = await client.query(
    `INSERT INTO app.mrp_run(company_id,branch_id,mps_plan_id,idempotency_key,basis_at,
       input_snapshot,status,algorithm_version,version_no,previous_run_id,horizon_start,horizon_end)
     VALUES($1,$2,$3,$4,$5,$6,'RUNNING',$7,$8,$9,$10,$11) RETURNING id`,
    [data.company,data.branch,data.planId,data.key,data.basisAt,JSON.stringify(data.snapshot),
      ALGORITHM_VERSION,data.version,data.previousId,data.horizonStart,data.horizonEnd]);
  const id = inserted.rows[0].id;
  let count = 0;
  for (const r of data.requirements) {
    const result = await client.query(
      `INSERT INTO app.mrp_requirement(company_id,branch_id,mrp_run_id,item_id,requirement_date,
         gross_quantity,net_quantity,proposed_action,available_quantity,scheduled_receipt_quantity,
         safety_stock_quantity,order_quantity,order_date,unit_cost_krw,estimated_cost_krw)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [data.company,data.branch,id,r.itemId,r.requirementDate,r.grossQuantity,r.netQuantity,
        r.proposedAction,r.availableQuantity,r.scheduledReceiptQuantity,r.safetyStockQuantity,
        r.orderQuantity,r.orderDate,r.unitCostKrw,r.estimatedCostKrw]);
    count += result.rowCount ?? 0;
  }
  const final = await client.query(
    `UPDATE app.mrp_run SET status='CALCULATED',requirement_count=$2,total_estimated_cost_krw=$3
     WHERE id=$1 RETURNING id,branch_id,mps_plan_id,version_no,previous_run_id,status,algorithm_version,
       horizon_start::text,horizon_end::text,
       to_char(basis_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD"T"HH24:MI:SS.US')||'+09:00' AS basis_at`,
    [id,count,data.total]);
  return { run: final.rows[0], written: { runs: inserted.rowCount ?? 0, requirements: count },
    summary: { requirement_count: count, total_estimated_cost_krw: data.total } };
}
