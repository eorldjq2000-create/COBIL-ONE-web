import { planGraph } from './calcBom';
import { validateDate, orderDate } from './calcDates';
import { quantity, quantityText, roundedOrder, costInWon, ceilDivide, SCALE, MAX_WON } from './calcNumeric';
import { MrpCalculationError, type MrpInput, type MrpRequirement } from './types';

export const ALGORITHM_VERSION = 'mrp-exact-v1';
const ZERO = BigInt(0);

export function calculateMrp(input: MrpInput) {
  validateDate(input.asOfDate);
  const buckets = new Map<string, Map<string, bigint>>();
  const addDemand = (id: string, date: string, amount: bigint) => {
    validateDate(date);
    if (amount === ZERO) return;
    const dates = buckets.get(id) ?? new Map<string, bigint>();
    dates.set(date, (dates.get(date) ?? ZERO) + amount);
    buckets.set(id, dates);
  };
  for (const demand of input.demands) {
    addDemand(demand.itemId, demand.date, quantity(demand.quantity));
  }
  const graph = planGraph(input, [...buckets.keys()]);
  const balances = new Map<string, bigint>();
  for (const row of input.stock) {
    balances.set(row.itemId, (balances.get(row.itemId) ?? ZERO) + quantity(row.quantity, true));
  }
  for (const supply of input.supplies) {
    validateDate(supply.date);
    quantity(supply.quantity);
  }
  const requirements: MrpRequirement[] = [];
  let total = ZERO;
  for (const id of graph.order) {
    const item = graph.items.get(id)!;
    const safety = quantity(item.safetyStock);
    const minimum = quantity(item.minOrderQuantity);
    const multiple = quantity(item.orderMultiple);
    let available = balances.get(id) ?? ZERO;
    const supplies = input.supplies.filter((row) => row.itemId === id)
      .sort((a, b) => a.date.localeCompare(b.date));
    let nextSupply = 0;
    for (const [date, gross] of [...(buckets.get(id) ?? [])].sort(([a], [b]) => a.localeCompare(b))) {
      let receipt = ZERO;
      while (nextSupply < supplies.length && supplies[nextSupply].date <= date) {
        receipt += quantity(supplies[nextSupply++].quantity);
      }
      available += receipt;
      // Original netting rule: src/lib/mrp/bomExplosionEngine.ts:149-153.
      const shortage = gross + safety - available;
      const net = shortage > ZERO ? shortage : ZERO;
      const ordered = roundedOrder(net, minimum, multiple);
      const releaseDate = orderDate(date, item.leadTimeDays);
      const cost = costInWon(ordered, item.unitCostKrw);
      total += cost;
      if (total > MAX_WON) throw new MrpCalculationError('AMOUNT_OUT_OF_RANGE');
      const bom = graph.boms.get(id);
      requirements.push({ itemId: id, requirementDate: date, grossQuantity: quantityText(gross),
        availableQuantity: quantityText(available), scheduledReceiptQuantity: quantityText(receipt),
        safetyStockQuantity: quantityText(safety), netQuantity: quantityText(net),
        orderQuantity: quantityText(ordered), orderDate: releaseDate, unitCostKrw: item.unitCostKrw,
        estimatedCostKrw: cost.toString(), proposedAction: ordered === ZERO ? 'NONE' : bom ? 'PRODUCE' : 'PURCHASE' });
      available += ordered - gross;
      // Explode the actual proposed production quantity, including MOQ surplus.
      if (bom && ordered > ZERO) {
        for (const component of bom.components) {
          const needed = ceilDivide(ordered * quantity(component.quantity) *
            (SCALE + quantity(component.scrapRate)), SCALE * quantity(bom.yieldRate));
          addDemand(component.itemId, releaseDate, needed);
        }
      }
    }
  }
  return { requirements, totalEstimatedCostKrw: total.toString(),
    bomVersions: [...graph.boms.values()].map(({ id, itemId, revision }) => ({ id, itemId, revision })) };
}
