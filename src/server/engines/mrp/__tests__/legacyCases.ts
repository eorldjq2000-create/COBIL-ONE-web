import type { BOMNode } from '@/lib/mrp/bomExplosionEngine';

const node = (overrides: Partial<BOMNode> = {}): BOMNode => ({
  itemId: 'part', itemName: 'Part', qtyPerParent: 2, unitPrice: 125,
  currentStock: 3, safetyStock: 2, inFlightQty: 4, leadTimeDays: 3,
  moq: 10, packSize: 4, ...overrides,
});

export const legacyCases = [
  {
    name: 'shortage with safety stock, scheduled receipt and order multiple',
    roots: [node()], quantity: 10, dueDate: '2026-03-01',
    expected: [{ itemId: 'part', gross: '20', net: '15', order: '16',
      orderDate: '2026-02-26', cost: '2000' }],
  },
  {
    name: 'available stock fully covers the demand',
    roots: [node({ currentStock: 30 })], quantity: 10, dueDate: '2026-01-01',
    expected: [{ itemId: 'part', gross: '20', net: '0', order: '0',
      orderDate: '2025-12-29', cost: '0' }],
  },
  {
    name: 'two level bill of materials',
    roots: [node({ itemId: 'product', qtyPerParent: 1, currentStock: 2,
      safetyStock: 0, inFlightQty: 0, moq: 1, packSize: 1, leadTimeDays: 0,
      unitPrice: 0, children: [node({ qtyPerParent: 3, unitPrice: 50,
        currentStock: 1, safetyStock: 1, inFlightQty: 2, moq: 1,
        packSize: 1, leadTimeDays: 2 })] })],
    quantity: 6, dueDate: '2026-01-02',
    expected: [
      { itemId: 'product', gross: '6', net: '4', order: '4',
        orderDate: '2026-01-02', cost: '0' },
      { itemId: 'part', gross: '12', net: '10', order: '10',
        orderDate: '2025-12-31', cost: '500' },
    ],
  },
];
