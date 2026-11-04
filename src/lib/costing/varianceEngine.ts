import type { CostVarianceResult, PrimaryVarianceCause } from './types';

export interface OrderStandardInputs {
  order_id: string;
  product_name: string;
  sku?: string | null;
  quantity: number;
  standard_unit_material_cost: number;
  standard_unit_labor_cost: number;
  standard_unit_overhead_cost: number;
  standard_hours_per_unit: number;
  standard_labor_rate: number;
}

export interface OrderActualInputs {
  actual_material_cost: number;
  actual_material_qty?: number;
  standard_material_qty?: number;
  actual_material_unit_price?: number;
  standard_material_unit_price?: number;
  actual_hours: number;
  actual_labor_rate: number;
  actual_overhead_cost: number;
}

export function determinePrimaryCause(variances: {
  material_price: number;
  material_qty: number;
  labor_rate: number;
  labor_eff: number;
  overhead: number;
}): PrimaryVarianceCause {
  const list: { cause: PrimaryVarianceCause; absVal: number }[] = [
    { cause: '재료 가격', absVal: Math.abs(variances.material_price) },
    { cause: '재료 수량', absVal: Math.abs(variances.material_qty) },
    { cause: '노무 임률', absVal: Math.abs(variances.labor_rate) },
    { cause: '노무 능률', absVal: Math.abs(variances.labor_eff) },
    { cause: '간접비', absVal: Math.abs(variances.overhead) },
  ];

  list.sort((a, b) => b.absVal - a.absVal);

  if (list[0].absVal === 0) {
    return '차이 없음';
  }
  return list[0].cause;
}

export function calculateOrderVariance(
  std: OrderStandardInputs,
  act: OrderActualInputs
): CostVarianceResult {
  const qty = std.quantity > 0 ? std.quantity : 1;

  const stdMatTotal = Math.round(std.standard_unit_material_cost * qty);
  const stdLaborTotal = Math.round(std.standard_unit_labor_cost * qty);
  const stdOverheadTotal = Math.round(std.standard_unit_overhead_cost * qty);
  const stdTotal = stdMatTotal + stdLaborTotal + stdOverheadTotal;

  const actLaborTotal = Math.round(act.actual_hours * act.actual_labor_rate);
  const actMatTotal = Math.round(act.actual_material_cost);
  const actOverheadTotal = Math.round(act.actual_overhead_cost);
  const actTotal = actMatTotal + actLaborTotal + actOverheadTotal;

  const totalVariance = actTotal - stdTotal;

  // 1. 재료 가격 차이 = (실제단가 - 표준단가) * 실제수량
  // 만약 단가 데이터가 세분화되지 않은 경우 총 재료비 차이를 가격/수량 중 수량 비율로 배분
  let matPriceVar = 0;
  let matQtyVar = 0;
  if (
    act.actual_material_unit_price !== undefined &&
    act.standard_material_unit_price !== undefined &&
    act.actual_material_qty !== undefined
  ) {
    matPriceVar = Math.round(
      (act.actual_material_unit_price - act.standard_material_unit_price) * act.actual_material_qty
    );
    const stdQty = act.standard_material_qty ?? qty;
    matQtyVar = Math.round(
      (act.actual_material_qty - stdQty) * act.standard_material_unit_price
    );
  } else {
    // 세부 수량 단가 미지정 시 전체 재료비 차이를 가격차이로 기본 반영
    matPriceVar = actMatTotal - stdMatTotal;
    matQtyVar = 0;
  }

  // 2. 노무 임률 차이 = (실제임률 - 표준임률) * 실제시간
  const laborRateVar = Math.round((act.actual_labor_rate - std.standard_labor_rate) * act.actual_hours);

  // 3. 노무 능률 차이 = (실제시간 - 표준시간) * 표준임률
  const stdHoursTotal = std.standard_hours_per_unit * qty;
  const laborEffVar = Math.round((act.actual_hours - stdHoursTotal) * std.standard_labor_rate);

  // 4. 간접비 차이 = 실제간접비 - 배부(표준)간접비
  const overheadVar = actOverheadTotal - stdOverheadTotal;

  const primaryCause = determinePrimaryCause({
    material_price: matPriceVar,
    material_qty: matQtyVar,
    labor_rate: laborRateVar,
    labor_eff: laborEffVar,
    overhead: overheadVar,
  });

  return {
    order_id: std.order_id,
    product_name: std.product_name,
    sku: std.sku || null,
    quantity: qty,
    standard_material_cost: stdMatTotal,
    standard_labor_cost: stdLaborTotal,
    standard_overhead_cost: stdOverheadTotal,
    standard_total_cost: stdTotal,
    actual_material_cost: actMatTotal,
    actual_labor_cost: actLaborTotal,
    actual_overhead_cost: actOverheadTotal,
    actual_total_cost: actTotal,
    total_variance: totalVariance,
    material_price_variance: matPriceVar,
    material_qty_variance: matQtyVar,
    labor_rate_variance: laborRateVar,
    labor_eff_variance: laborEffVar,
    overhead_variance: overheadVar,
    primary_cause: primaryCause,
  };
}
