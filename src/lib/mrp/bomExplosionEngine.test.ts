import { describe, expect, it } from 'vitest';
import { explodeBOM, BOMNode } from './bomExplosionEngine';

describe('bomExplosionEngine - explodeBOM', () => {
  it('calculates gross and net required quantities for single-level BOM', () => {
    const rootNodes: BOMNode[] = [
      {
        itemId: 'MAT-01',
        itemName: 'Steel Plate',
        qtyPerParent: 2,
        unitPrice: 5000,
        currentStock: 10,
      },
      {
        itemId: 'MAT-02',
        itemName: 'Screw M4',
        qtyPerParent: 8,
        unitPrice: 100,
        currentStock: 100,
      },
    ];

    const result = explodeBOM(rootNodes, 10);

    expect(result.hasCircularRef).toBe(false);
    expect(result.materials).toHaveLength(2);

    const steel = result.materials.find((m) => m.itemId === 'MAT-01');
    expect(steel).toBeDefined();
    expect(steel?.grossRequiredQty).toBe(20); // 2 * 10
    expect(steel?.currentStockQty).toBe(10);
    expect(steel?.netRequiredQty).toBe(10); // 20 - 10
    expect(steel?.estimatedCost).toBe(50000); // 10 * 5000

    const screw = result.materials.find((m) => m.itemId === 'MAT-02');
    expect(screw).toBeDefined();
    expect(screw?.grossRequiredQty).toBe(80); // 8 * 10
    expect(screw?.netRequiredQty).toBe(0); // 80 <= 100 stock
    expect(screw?.estimatedCost).toBe(0);
  });

  it('handles multi-level nested BOM hierarchy recursively', () => {
    const rootNodes: BOMNode[] = [
      {
        itemId: 'SUB-ASSY-01',
        itemName: 'Motor Assembly',
        qtyPerParent: 1,
        unitPrice: 30000,
        currentStock: 2,
        children: [
          {
            itemId: 'RAW-COPPER',
            itemName: 'Copper Wire',
            qtyPerParent: 5,
            unitPrice: 1000,
            currentStock: 10,
          },
          {
            itemId: 'RAW-ROTOR',
            itemName: 'Rotor Core',
            qtyPerParent: 1,
            unitPrice: 8000,
            currentStock: 0,
          },
        ],
      },
    ];

    const result = explodeBOM(rootNodes, 5);

    expect(result.materials).toHaveLength(3);
    const subAssy = result.materials.find((m) => m.itemId === 'SUB-ASSY-01');
    expect(subAssy?.grossRequiredQty).toBe(5);
    expect(subAssy?.netRequiredQty).toBe(3); // 5 - 2

    const copper = result.materials.find((m) => m.itemId === 'RAW-COPPER');
    expect(copper?.grossRequiredQty).toBe(15); // 만들 반제품 3 × 5 (상위 재고 2 차감 후 전개)
    expect(copper?.netRequiredQty).toBe(5); // 15 - 재고 10
    expect(copper?.estimatedCost).toBe(5000); // 5 × 1000
  });

  it('detects circular references and prevents infinite recursion', () => {
    const nodeB: BOMNode = {
      itemId: 'NODE-B',
      itemName: 'Node B',
      qtyPerParent: 1,
      unitPrice: 100,
      currentStock: 0,
      children: [],
    };

    const nodeA: BOMNode = {
      itemId: 'NODE-A',
      itemName: 'Node A',
      qtyPerParent: 1,
      unitPrice: 100,
      currentStock: 0,
      children: [nodeB],
    };

    // Create circular loop
    nodeB.children = [nodeA];

    const result = explodeBOM([nodeA], 1);
    expect(result.hasCircularRef).toBe(true);
  });
});
