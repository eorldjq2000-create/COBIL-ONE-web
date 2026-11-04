import { HelpdeskCostItem } from './types';

export interface CalculatedCost {
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
}

export function calculateTotalCost(items: HelpdeskCostItem[] = []): CalculatedCost {
  const supplyAmount = items.reduce((acc, cur) => acc + (Math.max(0, cur.amount) || 0), 0);
  const vatAmount = Math.floor(supplyAmount * 0.1);
  const totalAmount = supplyAmount + vatAmount;

  return {
    supplyAmount,
    vatAmount,
    totalAmount,
  };
}
