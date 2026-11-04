export class CircularBomError extends Error {
  readonly code = 'CIRCULAR_BOM_DETECTED';
  readonly cyclePath: string[];

  constructor(cyclePath: string[]) {
    super(`BOM 순환 참조가 감지되었습니다: ${cyclePath.join(' -> ')}`);
    this.name = 'CircularBomError';
    this.cyclePath = cyclePath;
  }
}

export interface RawBomMaterial {
  name: string;
  qty: number | string;
  unit?: string;
  sku_code?: string;
}

export interface RawBomDoc {
  id?: string;
  product_name: string;
  product_code?: string;
  materials: RawBomMaterial[];
}

export interface RawInventoryItem {
  id: string;
  item_name?: string;
  sku_code?: string;
  standard_cost?: number;
  standard_price?: number;
  moving_average_cost?: number;
  cost_price?: number;
  price?: number;
}

export interface RawRoutingStep {
  id?: string;
  item?: string;
  stationName?: string;
  standard_hours?: number;
  labor_rate?: number;
  stepNumber?: number;
}

export function resolveItemPrice(item?: RawInventoryItem): {
  unitCost: number;
  isFallback: boolean;
  missing: boolean;
} {
  if (!item) return { unitCost: 0, isFallback: true, missing: true };

  const std = Number(item.standard_cost ?? item.standard_price);
  if (!isNaN(std) && std > 0) {
    return { unitCost: std, isFallback: false, missing: false };
  }

  const fallback = Number(item.moving_average_cost ?? item.cost_price ?? item.price);
  if (!isNaN(fallback) && fallback > 0) {
    return { unitCost: fallback, isFallback: true, missing: false };
  }

  return { unitCost: 0, isFallback: true, missing: true };
}

export function findMatchingItem(items: RawInventoryItem[], mat: RawBomMaterial): RawInventoryItem | undefined {
  if (mat.sku_code) {
    const bySku = items.find((i) => i.sku_code === mat.sku_code);
    if (bySku) return bySku;
  }
  return items.find((i) => i.item_name === mat.name);
}

export function findMatchingBom(boms: RawBomDoc[], nameOrSku: string): RawBomDoc | undefined {
  return boms.find(
    (b) => b.product_name === nameOrSku || (b.product_code && b.product_code === nameOrSku)
  );
}
