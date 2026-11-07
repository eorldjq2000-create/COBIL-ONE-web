import { describe, expect, it } from 'vitest';
import type { BOMNode } from '@/lib/mrp/bomExplosionEngine';
import { calculateMrp } from '../calc';
import type { MrpInput } from '../types';
import { item } from './input';
import { legacyCases } from './legacyCases';

describe('captured original engine parity', () => {
  for (const c of legacyCases) {
    it(c.name, () => {
      const data: MrpInput = { asOfDate: '2026-01-01', items: [], boms: [],
        stock: [], supplies: [], demands: [] };
      const visit = (n: BOMNode) => {
        data.items.push(item(n.itemId, { safetyStock: String(n.safetyStock ?? 0),
          leadTimeDays: n.leadTimeDays ?? 3, minOrderQuantity: String(n.moq ?? 1),
          orderMultiple: String(n.packSize ?? 1), unitCostKrw: String(n.unitPrice) }));
        data.stock.push({ itemId: n.itemId, quantity: String(n.currentStock) });
        data.supplies.push({ itemId: n.itemId, quantity: String(n.inFlightQty ?? 0),
          date: '2025-01-01' });
        if (n.children?.length) {
          data.boms.push({ id: n.itemId, itemId: n.itemId, revision: '1',
            validFrom: '2020-01-01', validTo: null, yieldRate: '1',
            components: n.children.map((child) => ({ itemId: child.itemId,
              quantity: String(child.qtyPerParent), scrapRate: '0' })) });
          n.children.forEach(visit);
        }
      };
      c.roots.forEach(visit);
      data.demands = c.roots.map((n) => ({ itemId: n.itemId,
        quantity: String(n.qtyPerParent * c.quantity), date: c.dueDate }));
      const actual = calculateMrp(data).requirements.map((r) => ({
        itemId: r.itemId, gross: r.grossQuantity, net: r.netQuantity,
        order: r.orderQuantity, orderDate: r.orderDate, cost: r.estimatedCostKrw,
      }));
      expect(actual).toEqual(c.expected);
    });
  }
});
