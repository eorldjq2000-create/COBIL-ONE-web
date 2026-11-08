import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { RunInput } from './schema';
import { buildPlans } from './buildPlans';
import { readProductionShiftCapacity } from '@/server/production/w4/shiftCapacity';

export async function readInputs(client: PoolClient, companyId: string, branchId: string | null,
  input: RunInput) {
  const source = (await client.query(`SELECT id,branch_id,status,basis_at,input_snapshot
    FROM app.mrp_run WHERE company_id=$1 AND id=$2
    AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL FOR UPDATE`,
  [companyId, input.mrp_run_id, branchId])).rows[0];
  if (!source) throw new HttpError(404, 'NOT_FOUND', 'MRP 실행을 찾을 수 없습니다');
  if (!['FROZEN', 'RELEASED'].includes(source.status)) {
    throw new HttpError(409, 'MRP_NOT_CONFIRMED', '확정된 MRP 실행이 필요합니다');
  }
  await readProductionShiftCapacity(client, { companyId, branchId, starts_on: input.start_date, ends_on: input.end_date });
  const existing = await client.query(`SELECT id FROM app.crp_run
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid AND mrp_run_id=$3
    AND period_start=$4 AND period_end=$5 AND bucket_type=$6 AND input_snapshot IS NOT NULL FOR UPDATE`,
  [companyId, branchId, input.mrp_run_id, input.start_date, input.end_date, input.bucket_type]);
  if (existing.rowCount) throw new HttpError(409, 'CRP_ALREADY_RUN', '해당 기간의 CRP 결과가 이미 있습니다');

  // Prevent phantom inserts and changing inputs between reads. Shared locks allow concurrent CRP reads.
  // The source row lock above serializes runs for the same MRP; all reads/writes use this transaction.
  await client.query(`LOCK TABLE app.mrp_requirement,app.production_order,app.routing,
    app.routing_operation,app.equipment IN SHARE MODE`);
  const args = [companyId, branchId];
  const requirements = (await client.query(`SELECT id,item_id,requirement_date::text,
    gross_quantity::text,net_quantity::text,proposed_action FROM app.mrp_requirement
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
    AND mrp_run_id=$3 AND cancelled_at IS NULL ORDER BY id FOR UPDATE`,
  [...args, input.mrp_run_id])).rows;
  const orders = (await client.query(`SELECT id,item_id,bom_id,routing_id,planned_quantity::text,
    due_date::text,status,mrp_requirement_id FROM app.production_order
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid AND cancelled_at IS NULL
    AND status <> 'CANCELLED' ORDER BY id FOR UPDATE`, args)).rows;
  const routings = (await client.query(`SELECT id,item_id,revision,status FROM app.routing
    WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
    AND cancelled_at IS NULL ORDER BY id FOR UPDATE`, args)).rows;
  const operations = (await client.query(`SELECT id,routing_id,sequence_no,work_center_id,
    setup_minutes::text,run_minutes::text FROM app.routing_operation
    WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
    AND cancelled_at IS NULL ORDER BY routing_id,sequence_no FOR UPDATE`, args)).rows;
  const equipment = (await client.query(`SELECT id,status,crp_daily_hours::text,crp_equipment_count
    FROM app.equipment WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
    AND cancelled_at IS NULL ORDER BY id FOR UPDATE`, args)).rows;
  const { plans, usedOperations } = buildPlans(requirements, orders, routings, operations, input.start_date);
  const usedCenters = new Set(usedOperations.map((op) => op.work_center_id));
  const capacities = equipment.filter((e) => usedCenters.has(e.id)).map((e) => ({
    id: e.id, equipment_count: e.status === 'ACTIVE' ? e.crp_equipment_count : 0,
    daily_hours: e.crp_daily_hours,
  }));
  return { source, requirements, orders, routings, operations, equipment,
    plans, operationsUsed: usedOperations, capacities };
}
