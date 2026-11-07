import { describe, expect, it } from 'vitest';
import { explodeBOM } from '@/lib/mrp/bomExplosionEngine';
import { legacyCases } from './legacyCases';

describe('original Firestore-independent MRP calculation', () => {
  for (const c of legacyCases) {
    it(c.name, () => {
      const result = explodeBOM(c.roots, c.quantity, c.dueDate);
      const actual = result.materials.map((m) => ({
        itemId: m.itemId, gross: String(m.grossRequiredQty),
        net: String(m.netRequiredQty), order: String(m.moqRoundedQty),
        orderDate: m.suggestedOrderDate, cost: String(m.estimatedCost),
      }));
      console.info(JSON.stringify({ name: c.name, actual }));
      expect(result.hasCircularRef).toBe(false);
      expect(actual).toEqual(c.expected);
    });
  }
});
