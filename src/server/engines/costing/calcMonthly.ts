import { allocate, splitWip } from './calcAllocation';
import { decimal, laborAmount, money, quantityString, unitAmount, ZERO } from './calcMoney';
import { calculateVariance } from './calcVariance';
import type { CostSettings } from './schema';
import type { ComponentResult, ComponentType, OrderInput } from './types';

export function calculateMonthly(inputs: OrderInput[], pool: bigint, settings: CostSettings) {
  const weights = inputs.map((order) => {
    if (settings.allocation_base === 'QUANTITY') return decimal(order.completed, 6);
    if (settings.allocation_base === 'LABOR_COST') return laborAmount(order.minutes, settings.labor_rate_per_hour);
    return decimal(order.minutes, 4);
  });
  const shares = allocate(pool, weights);
  const components: ComponentResult[] = [];
  for (const [index, order] of inputs.entries()) {
    const standard = settings.standards[order.itemId];
    if (!standard) throw new RangeError('MISSING_STANDARD_COST');
    const available = quantityString(decimal(order.planned, 6) - decimal(order.before, 6));
    const parity = calculateVariance({ quantity: available, ...standard }, {
      material: order.material, minutes: order.minutes, rate: settings.labor_rate_per_hour, overhead: shares[index],
    });
    const amounts: Record<ComponentType, bigint> = {
      MATERIAL: money(parity.actual_material_cost + order.opening.MATERIAL),
      LABOR: money(parity.actual_labor_cost + order.opening.LABOR),
      EXPENSE: money(order.expense + order.opening.EXPENSE),
      OVERHEAD: money(parity.actual_overhead_cost + order.opening.OVERHEAD),
    };
    const standards: Record<ComponentType, bigint> = {
      MATERIAL: parity.standard_material_cost, LABOR: parity.standard_labor_cost,
      EXPENSE: unitAmount(standard.expense, available), OVERHEAD: parity.standard_overhead_cost,
    };
    for (const type of ['MATERIAL', 'LABOR', 'EXPENSE', 'OVERHEAD'] as const) {
      const split = splitWip(amounts[type], order.completed, available);
      components.push({ orderId: order.id, itemId: order.itemId, type, amount: amounts[type], ...split,
        standard: standards[type], variance: money(amounts[type] - standards[type]), basis: {
          method: 'MONTHLY_WEIGHTED_AVERAGE', allocation_base: settings.allocation_base,
          completed_quantity: order.completed, available_quantity: available, planned_quantity: order.planned,
          completed_to_date: quantityString(decimal(order.before, 6) + decimal(order.completed, 6)),
          labor_minutes: order.minutes, opening_wip_krw: order.opening[type].toString(),
        } });
    }
  }
  const sum = (field: 'amount' | 'finished' | 'wip' | 'standard' | 'variance') =>
    components.reduce((total, row) => money(total + row[field]), ZERO).toString();
  return { components, summary: { actual: sum('amount'), standard: sum('standard'), variance: sum('variance'),
    finished: sum('finished'), wip: sum('wip'), orders: inputs.length } };
}
