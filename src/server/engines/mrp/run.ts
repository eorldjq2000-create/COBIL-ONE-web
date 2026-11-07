import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { calculateMrp, ALGORITHM_VERSION } from './calc';
import { loadInput, lockInputs } from './loadInput';
import { saveResult } from './saveResult';
import { MrpCalculationError } from './types';
import type { RunInput } from './schema';

export async function runMrp(ctx: RouteContext<RunInput>) {
  const { client,companyId,input } = ctx;
  const branch = ctx.branchId?.toLowerCase() ?? null;
  try {
    await lockInputs(client);
    const loaded = await loadInput(client, companyId, branch, input.mps_plan_id);
    const previous = (await client.query(
      `SELECT id,status,version_no,branch_id,cancelled_at FROM app.mrp_run
       WHERE company_id=$1 AND mps_plan_id=$2 AND algorithm_version=$3
       ORDER BY version_no DESC LIMIT 1 FOR UPDATE`,
      [companyId,input.mps_plan_id,ALGORITHM_VERSION])).rows[0];
    if ((previous && (input.previous_run_id !== previous.id || previous.status === 'CLOSED' ||
      !['CALCULATED','FROZEN','RELEASED'].includes(previous.status) || previous.cancelled_at ||
      previous.branch_id !== branch)) || (!previous && input.previous_run_id)) {
      throw new HttpError(409, 'NEW_VERSION_REQUIRED', '직전 실행을 지정한 새 버전이 필요합니다');
    }
    const result = calculateMrp(loaded.calculation);
    let start = loaded.plan.horizon_start;
    let end = loaded.plan.horizon_end;
    for (const r of result.requirements) {
      if (r.orderDate < start) start = r.orderDate;
      if (r.requirementDate > end) end = r.requirementDate;
    }
    await client.query('SELECT app.assert_mrp_open($1,$2,$3,$4)', [companyId,branch,start,end]);
    return await saveResult(client, { company: companyId,branch,planId: input.mps_plan_id,
      key: ctx.idempotencyKey!,previousId: previous?.id ?? null,
      version: (previous?.version_no ?? 0) + 1,basisAt: loaded.basisAt,
      horizonStart: start,horizonEnd: end,requirements: result.requirements,
      total: result.totalEstimatedCostKrw,
      snapshot: { calculation: loaded.calculation,source: loaded.source,
        bom_versions: result.bomVersions,algorithm_version: ALGORITHM_VERSION } });
  } catch (error) {
    if (error instanceof MrpCalculationError) {
      throw new HttpError(409, error.code, 'MRP 입력 수량·금액·일자와 BOM을 확인해 주세요');
    }
    if (error && typeof error === 'object' && 'code' in error &&
      ['55P03','40P01','40001'].includes(String(error.code))) {
      throw new HttpError(409, 'INPUT_BUSY', '입력 자료가 변경 중입니다. 다시 실행해 주세요');
    }
    throw error;
  }
}
