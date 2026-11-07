import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { calcCrp } from './calc';
import { readInputs } from './readInputs';
import { CrpInputError } from './types';
import type { RunInput } from './schema';

export async function runCrp(ctx: RouteContext<RunInput>) {
  const { client, companyId, input } = ctx;
  const branchId = ctx.branchId || null;
  try {
    const snapshot = await readInputs(client, companyId, branchId, input);
    const cells = calcCrp({ ...input, plans: snapshot.plans,
      operations: snapshot.operationsUsed, capacities: snapshot.capacities });
    const inserted = await client.query(`INSERT INTO app.crp_run
      (company_id,branch_id,mrp_run_id,idempotency_key,basis_at,status,input_snapshot,
       algorithm_version,period_start,period_end,bucket_type)
      VALUES ($1,$2,$3,$4,clock_timestamp(),'RUNNING',$5,'crp-pg-v1',$6,$7,$8)
      RETURNING id,basis_at`, [companyId, branchId, input.mrp_run_id, ctx.idempotencyKey,
      JSON.stringify({ ...snapshot, options: input }), input.start_date, input.end_date, input.bucket_type]);
    const { id, basis_at: basisAt } = inserted.rows[0];
    let written = 0;
    for (const cell of cells) {
      const result = await client.query(`INSERT INTO app.crp_load
        (company_id,branch_id,crp_run_id,work_center_id,bucket_date,capacity_minutes,load_minutes)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [companyId, branchId, id, cell.work_center_id,
        cell.bucket_date, cell.capacity_minutes, cell.load_minutes]);
      written += result.rowCount || 0;
    }
    await client.query(`UPDATE app.crp_run SET status='CALCULATED' WHERE id=$1 AND company_id=$2`, [id, companyId]);
    return { id, status: 'CALCULATED', basis_at: basisAt, algorithm_version: 'crp-pg-v1',
      rows_written: { crp_run: inserted.rowCount, crp_load: written },
      summary: {
        load_minutes: cells.reduce((sum, c) => sum + BigInt(c.load_minutes), BigInt(0)).toString(),
        capacity_minutes: cells.reduce((sum, c) => sum + BigInt(c.capacity_minutes), BigInt(0)).toString(),
        overloaded_buckets: cells.filter((c) => c.overloaded).length,
      } };
  } catch (error) {
    if (error instanceof CrpInputError) {
      throw new HttpError(409, 'CRP_INPUT_INVALID', 'CRP 입력 또는 계산 범위를 확인하세요');
    }
    throw error;
  }
}
