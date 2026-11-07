import type { MrpInput, MrpItem } from '../types';

export const item = (id = 'part', overrides: Partial<MrpItem> = {}): MrpItem => ({
  id, safetyStock: '0', leadTimeDays: 0, minOrderQuantity: '0',
  orderMultiple: '0.000001', unitCostKrw: '0', ...overrides,
});

export const input = (overrides: Partial<MrpInput> = {}): MrpInput => ({
  asOfDate: '2026-01-01', items: [item()], boms: [], stock: [], supplies: [],
  demands: [{ itemId: 'part', quantity: '1', date: '2026-01-02' }],
  ...overrides,
});
