import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { calculateBatch } from './calcBatch';
import { lockScope, readInput, readRounding } from './prepare';
import { persist } from './persist';
import type { RunInput, ValuationScope } from './schema';

export async function runValuation(ctx: RouteContext<RunInput>) {
  const scope: ValuationScope = { companyId: ctx.companyId, branchId: ctx.branchId ?? null,
    taxUnitId: ctx.input.tax_unit_id ?? null };
  try {
    await lockScope(ctx.client, scope, ctx.input.from_date);
    const rounding = await readRounding(ctx.client, scope.companyId);
    const { opening, movements } = await readInput(ctx.client, scope, ctx.input.from_date);
    const result = (() => {
      try { return calculateBatch(movements, opening, rounding); }
      catch { throw new HttpError(409, 'VALUATION_CALCULATION_CONFLICT', '재고 수량 또는 평가 금액을 확인해야 합니다'); }
    })();
    return await persist(ctx.client, scope, ctx.input.from_date, ctx.memberId, rounding, result);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error &&
      (error.code === '55P03' || error.code === '40P01')) {
      throw new HttpError(409, 'VALUATION_BUSY', '재고 평가 관련 작업이 진행 중입니다');
    }
    throw error;
  }
}
