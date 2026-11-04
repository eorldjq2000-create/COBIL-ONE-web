import type {
  ImportLineItem,
  ImportCustomsInfo,
  ImportCostItem,
  LandedCostAllocationMethod,
  LandedCostAllocationResult,
} from './types';

export interface LandedCostInputExtras {
  duty?: number;
  vat?: number;
  fee?: number;
  costs?: ImportCostItem[] | number;
}

export type LandedCostExtras =
  | number
  | ImportCostItem[]
  | LandedCostInputExtras;

export interface LandedCostOptions {
  fx_rate?: number;
}

function resolveExtras(extras: LandedCostExtras): {
  duty: number;
  fee: number;
  costs: number;
  totalExtra: number;
} {
  if (typeof extras === 'number') {
    const totalExtra = Math.max(0, Math.round(extras));
    return { duty: 0, fee: 0, costs: totalExtra, totalExtra };
  }
  if (Array.isArray(extras)) {
    const costs = extras
      .filter((c) => (c.type as string) !== 'VAT')
      .reduce((acc, c) => acc + Math.max(0, Math.round(c.amount_krw || 0)), 0);
    return { duty: 0, fee: 0, costs, totalExtra: costs };
  }
  const duty = Math.max(0, Math.round(extras.duty || 0));
  const fee = Math.max(0, Math.round(extras.fee || 0));
  let costs = 0;
  if (typeof extras.costs === 'number') {
    costs = Math.max(0, Math.round(extras.costs));
  } else if (Array.isArray(extras.costs)) {
    costs = extras.costs
      .filter((c) => (c.type as string) !== 'VAT')
      .reduce((acc, c) => acc + Math.max(0, Math.round(c.amount_krw || 0)), 0);
  }
  return { duty, fee, costs, totalExtra: duty + fee + costs };
}

function computeWeights(
  lines: ImportLineItem[],
  method: LandedCostAllocationMethod
): number[] {
  if (lines.length === 0) return [];
  if (method === 'QTY') {
    const total = lines.reduce((acc, l) => acc + Math.max(0, l.qty), 0);
    if (total <= 0) return lines.map(() => 1 / lines.length);
    return lines.map((l) => Math.max(0, l.qty) / total);
  }
  if (method === 'WEIGHT') {
    const total = lines.reduce((acc, l) => acc + Math.max(0, l.weight_kg || 0), 0);
    if (total > 0) return lines.map((l) => Math.max(0, l.weight_kg || 0) / total);
  }
  const totalVal = lines.reduce(
    (acc, l) => acc + Math.max(0, l.goods_amount_krw || l.amount_foreign || l.qty * l.unit_price_foreign),
    0
  );
  if (totalVal <= 0) return lines.map(() => 1 / lines.length);
  return lines.map(
    (l) => Math.max(0, l.goods_amount_krw || l.amount_foreign || l.qty * l.unit_price_foreign) / totalVal
  );
}

export function allocateLandedCost(
  lines: ImportLineItem[],
  extras: LandedCostExtras = 0,
  method: LandedCostAllocationMethod = 'VALUE',
  options: LandedCostOptions = {}
): LandedCostAllocationResult {
  if (!lines || lines.length === 0) {
    return {
      lines: [],
      total_foreign_amount: 0,
      total_goods_krw: 0,
      total_duty_krw: 0,
      total_fee_krw: 0,
      total_costs_krw: 0,
      total_extra_krw: 0,
      total_landed_cost_krw: 0,
      allocation_method: method,
      rounding_adjustment: 0,
    };
  }

  const { duty, fee, costs, totalExtra } = resolveExtras(extras);
  const otherExtraKrw = fee + costs;
  const fxRate = options.fx_rate;

  const preparedLines = lines.map((l) => {
    const amountForeign = typeof l.amount_foreign === 'number' && Number.isFinite(l.amount_foreign) && l.amount_foreign > 0
      ? l.amount_foreign
      : Number(l.qty || 0) * Number(l.unit_price_foreign || 0);
    const goodsKrw = fxRate && fxRate > 0
      ? Math.round(amountForeign * fxRate)
      : typeof l.goods_amount_krw === 'number'
        ? l.goods_amount_krw
        : Math.round(amountForeign);
    return { ...l, amount_foreign: amountForeign, goods_amount_krw: goodsKrw };
  });

  const ratios = computeWeights(preparedLines, method);
  const n = preparedLines.length;

  let allocatedDutySum = 0;
  let allocatedOtherSum = 0;

  const resultLines: ImportLineItem[] = [];

  for (let i = 0; i < n; i++) {
    const isLast = i === n - 1;
    const ratio = ratios[i];

    const lineDuty = isLast ? duty - allocatedDutySum : Math.round(duty * ratio);
    const lineOther = isLast ? otherExtraKrw - allocatedOtherSum : Math.round(otherExtraKrw * ratio);

    allocatedDutySum += lineDuty;
    allocatedOtherSum += lineOther;

    const lineExtraTotal = lineDuty + lineOther;
    const lineGoodsKrw = preparedLines[i].goods_amount_krw!;
    const lineTotalKrw = lineGoodsKrw + lineExtraTotal;
    const lineQty = Math.max(1, preparedLines[i].qty || 1);
    const landedUnitCost = Math.round(lineTotalKrw / lineQty);

    resultLines.push({
      ...preparedLines[i],
      allocated_duty_krw: lineDuty,
      allocated_extra_cost_krw: lineOther,
      allocated_cost_krw: lineExtraTotal,
      landed_unit_cost_krw: landedUnitCost,
    });
  }

  const totalGoodsKrw = resultLines.reduce((acc, l) => acc + (l.goods_amount_krw || 0), 0);
  const totalForeignAmount = resultLines.reduce((acc, l) => acc + (l.amount_foreign || 0), 0);
  const totalAllocated = resultLines.reduce((acc, l) => acc + (l.allocated_cost_krw || 0), 0);

  return {
    lines: resultLines,
    total_foreign_amount: totalForeignAmount,
    total_goods_krw: totalGoodsKrw,
    total_duty_krw: duty,
    total_fee_krw: fee,
    total_costs_krw: costs,
    total_extra_krw: totalExtra,
    total_landed_cost_krw: totalGoodsKrw + totalAllocated,
    allocation_method: method,
    rounding_adjustment: totalExtra - totalAllocated,
  };
}
