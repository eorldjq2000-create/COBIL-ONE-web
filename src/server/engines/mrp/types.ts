export interface MrpItem {
  id: string;
  safetyStock: string;
  leadTimeDays: number;
  minOrderQuantity: string;
  orderMultiple: string;
  unitCostKrw: string;
}

export interface MrpBom {
  id: string;
  itemId: string;
  revision: string;
  validFrom: string;
  validTo: string | null;
  yieldRate: string;
  components: { itemId: string; quantity: string; scrapRate: string }[];
}

export interface MrpInput {
  asOfDate: string;
  items: MrpItem[];
  boms: MrpBom[];
  demands: { itemId: string; quantity: string; date: string }[];
  stock: { itemId: string; quantity: string }[];
  supplies: { itemId: string; quantity: string; date: string }[];
}

export interface MrpRequirement {
  itemId: string;
  requirementDate: string;
  grossQuantity: string;
  availableQuantity: string;
  scheduledReceiptQuantity: string;
  safetyStockQuantity: string;
  netQuantity: string;
  orderQuantity: string;
  orderDate: string;
  unitCostKrw: string;
  estimatedCostKrw: string;
  proposedAction: 'PURCHASE' | 'PRODUCE' | 'NONE';
}

export class MrpCalculationError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'MrpCalculationError';
  }
}
