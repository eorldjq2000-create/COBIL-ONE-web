import { quantity, SCALE } from './calcNumeric';
import { validateDate } from './calcDates';
import { MrpCalculationError, type MrpInput, type MrpBom } from './types';

export function planGraph(input: MrpInput, roots: string[]) {
  const items = new Map(input.items.map((item) => [item.id, item]));
  if (items.size !== input.items.length) throw new MrpCalculationError('DUPLICATE_ITEM');
  const boms = new Map<string, MrpBom>();
  const reachable = new Set<string>();
  const pending = [...roots];
  while (pending.length) {
    const id = pending.shift()!;
    if (reachable.has(id)) continue;
    if (!items.has(id)) throw new MrpCalculationError('ITEM_NOT_FOUND');
    reachable.add(id);
    const versions = input.boms.filter((bom) => bom.itemId === id);
    const active = versions.filter((bom) => {
      validateDate(bom.validFrom);
      if (bom.validTo) validateDate(bom.validTo);
      return bom.validFrom <= input.asOfDate && (!bom.validTo || bom.validTo >= input.asOfDate);
    });
    if (active.length > 1) throw new MrpCalculationError('AMBIGUOUS_BOM');
    if (versions.length && !active.length) throw new MrpCalculationError('BOM_NOT_EFFECTIVE');
    if (!active.length) continue;
    const bom = active[0];
    const yieldRate = quantity(bom.yieldRate);
    if (yieldRate <= BigInt(0) || yieldRate > SCALE || !bom.components.length) {
      throw new MrpCalculationError('INVALID_BOM');
    }
    boms.set(id, bom);
    for (const component of bom.components) {
      if (quantity(component.quantity) <= BigInt(0) || quantity(component.scrapRate) > SCALE) {
        throw new MrpCalculationError('INVALID_BOM');
      }
      pending.push(component.itemId);
    }
  }
  const degrees = new Map([...reachable].map((id) => [id, 0]));
  for (const bom of boms.values()) {
    for (const component of bom.components) {
      degrees.set(component.itemId, degrees.get(component.itemId)! + 1);
    }
  }
  const queue = [...reachable].filter((id) => degrees.get(id) === 0).sort();
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const component of boms.get(id)?.components ?? []) {
      const degree = degrees.get(component.itemId)! - 1;
      degrees.set(component.itemId, degree);
      if (!degree) queue.push(component.itemId);
    }
  }
  if (order.length !== reachable.size) throw new MrpCalculationError('BOM_CYCLE');
  return { items, boms, order };
}
