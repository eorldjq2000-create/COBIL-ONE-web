import { matchInventoryItem, MatchableItem } from './matchInventoryItem';

export interface BomInputMaterial {
  name: string;
  qty: number | string;
  unit?: string;
  sku_code?: string | null;
  sku?: string | null;
}

export interface InventoryItemForCost extends MatchableItem {
  moving_average_cost?: number;
  cost_price?: number;
  price?: number;
}

export interface BomMaterialCostItem {
  name: string;
  sku: string | null;
  qty: number;
  unit?: string;
  unitCost: number | null;
  cost: number | null;
}

export interface BomMaterialCostSummary {
  items: BomMaterialCostItem[];
  totalCost: number;
  hasMissingCost: boolean;
  missingCostMaterials: string[];
}

function resolveUnitCost(item: InventoryItemForCost | null): number | null {
  if (!item) return null;

  const mac = Number(item.moving_average_cost);
  if (!isNaN(mac) && mac > 0) return mac;

  const cp = Number(item.cost_price);
  if (!isNaN(cp) && cp > 0) return cp;

  const pr = Number(item.price);
  if (!isNaN(pr) && pr > 0) return pr;

  return null;
}

/**
 * BOM 자재 목록과 품목 마스터(재고) 목록을 받아
 * 자재별 단가(이동평균 -> 원가 -> 단가)와 총 재료비를 계산합니다.
 */
export function computeBomMaterialCost(
  materials: BomInputMaterial[],
  items: InventoryItemForCost[]
): BomMaterialCostSummary {
  const resultItems: BomMaterialCostItem[] = [];
  const missingCostMaterials: string[] = [];
  let totalCost = 0;

  for (const mat of materials) {
    const qty = Number(mat.qty) || 0;
    const sku = mat.sku_code || mat.sku || null;
    let matchedItem: InventoryItemForCost | null = null;

    try {
      matchedItem = matchInventoryItem(
        items,
        { sku_code: sku, name: mat.name },
        { allowNotFound: true }
      );
    } catch {
      matchedItem = null;
    }

    const resolvedSku = sku || (matchedItem?.sku_code ? String(matchedItem.sku_code) : null);
    const unitCost = resolveUnitCost(matchedItem);
    const cost = unitCost != null ? Math.round(unitCost * qty) : null;

    if (cost != null) {
      totalCost += cost;
    } else {
      missingCostMaterials.push(mat.name);
    }

    resultItems.push({
      name: mat.name,
      sku: resolvedSku,
      qty,
      unit: mat.unit,
      unitCost,
      cost,
    });
  }

  return {
    items: resultItems,
    totalCost,
    hasMissingCost: missingCostMaterials.length > 0,
    missingCostMaterials,
  };
}
