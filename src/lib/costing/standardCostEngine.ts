import type {
  CostSettings,
  StandardCostItem,
  StandardCostMaterial,
  StandardCostRouting,
} from './types';
import {
  CircularBomError,
  findMatchingBom,
  findMatchingItem,
  RawBomDoc,
  RawInventoryItem,
  RawRoutingStep,
  resolveItemPrice,
} from './standardCostTypes';

export {
  CircularBomError,
  findMatchingBom,
  findMatchingItem,
  resolveItemPrice,
};
export type { RawBomDoc, RawBomMaterial, RawInventoryItem, RawRoutingStep } from './standardCostTypes';

export function calculateStandardCost(
  targetProduct: { id?: string; product_name: string; product_code?: string; sku_code?: string },
  boms: RawBomDoc[],
  items: RawInventoryItem[],
  routings: RawRoutingStep[],
  settings: CostSettings,
  ancestors = new Set<string>(),
  pathStack: string[] = []
): StandardCostItem {
  const currentKey = targetProduct.product_code || targetProduct.product_name;

  if (ancestors.has(currentKey)) {
    throw new CircularBomError([...pathStack, currentKey]);
  }

  const nextAncestors = new Set(ancestors);
  nextAncestors.add(currentKey);
  const nextPath = [...pathStack, currentKey];

  const matchedBom = findMatchingBom(boms, targetProduct.product_name) ||
    (targetProduct.product_code ? findMatchingBom(boms, targetProduct.product_code) : undefined);

  let totalMaterialCost = 0;
  let missingPriceCount = 0;
  const materialsList: StandardCostMaterial[] = [];

  if (matchedBom && Array.isArray(matchedBom.materials)) {
    for (const mat of matchedBom.materials) {
      const qty = Number(mat.qty) || 0;
      const childBom = findMatchingBom(boms, mat.name) ||
        (mat.sku_code ? findMatchingBom(boms, mat.sku_code) : undefined);

      if (childBom) {
        const childRes = calculateStandardCost(
          { product_name: childBom.product_name, product_code: childBom.product_code },
          boms,
          items,
          routings,
          settings,
          nextAncestors,
          nextPath
        );
        const lineCost = Math.round(childRes.total_cost * qty);
        totalMaterialCost += lineCost;
        missingPriceCount += childRes.missing_price_count;
        materialsList.push({
          item_id: childBom.id,
          name: mat.name,
          sku: mat.sku_code || null,
          qty,
          unit: mat.unit,
          unit_cost: childRes.total_cost,
          total_cost: lineCost,
          is_fallback: false,
          has_missing_price: childRes.missing_price_count > 0,
          children: childRes.materials,
        });
      } else {
        const invItem = findMatchingItem(items, mat);
        const { unitCost, isFallback, missing } = resolveItemPrice(invItem);
        const lineCost = Math.round(unitCost * qty);
        totalMaterialCost += lineCost;
        if (missing) missingPriceCount++;

        materialsList.push({
          item_id: invItem?.id,
          name: mat.name,
          sku: mat.sku_code || invItem?.sku_code || null,
          qty,
          unit: mat.unit,
          unit_cost: unitCost,
          total_cost: lineCost,
          is_fallback: isFallback,
          has_missing_price: missing,
        });
      }
    }
  }

  const matchedRoutings = routings.filter(
    (r) => r.item === targetProduct.product_name || (targetProduct.product_code && r.item === targetProduct.product_code)
  ).sort((a, b) => (a.stepNumber || 0) - (b.stepNumber || 0));

  let totalLaborCost = 0;
  let totalOverheadCost = 0;
  const routingsList: StandardCostRouting[] = [];

  for (const step of matchedRoutings) {
    const hours = Number(step.standard_hours) || 0;
    const laborRate = Number(step.labor_rate) || settings.labor_rate_per_hour || 25000;
    const overheadRate = Number(settings.overhead_rate_per_hour) || 0;

    const stepLabor = Math.round(hours * laborRate);
    const stepOverhead = Math.round(hours * overheadRate);

    totalLaborCost += stepLabor;
    totalOverheadCost += stepOverhead;

    routingsList.push({
      step_number: step.stepNumber,
      station_name: step.stationName || '공정',
      standard_hours: hours,
      labor_rate: laborRate,
      labor_cost: stepLabor,
      overhead_rate: overheadRate,
      overhead_cost: stepOverhead,
    });
  }

  const totalCost = totalMaterialCost + totalLaborCost + totalOverheadCost;
  const now = new Date().toISOString();

  return {
    item_id: targetProduct.id || targetProduct.product_code || targetProduct.product_name,
    item_name: targetProduct.product_name,
    sku: targetProduct.sku_code || targetProduct.product_code || null,
    version: 'v1',
    effective_date: now.slice(0, 10),
    material_cost: totalMaterialCost,
    labor_cost: totalLaborCost,
    overhead_cost: totalOverheadCost,
    total_cost: totalCost,
    materials: materialsList,
    routings: routingsList,
    missing_price_count: missingPriceCount,
    calculated_at: now,
  };
}
