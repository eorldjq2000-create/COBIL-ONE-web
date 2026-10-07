import { kstDateStringAfterDays } from '../kst';

export interface BOMNode {
  itemId: string;
  itemName: string;
  qtyPerParent: number;
  unitPrice: number;
  currentStock: number;
  safetyStock?: number;       // 안전 재고
  inFlightQty?: number;       // 입고 예정(발주중) + 재공품(WIP)
  leadTimeDays?: number;      // 조달 리드타임 (일)
  moq?: number;               // 최소 발주 단위 (MOQ)
  packSize?: number;          // 포장 단위
  preferredVendorId?: string; // 기본 공급사 ID
  preferredVendorName?: string; // 기본 공급사명
  children?: BOMNode[];
}

export interface ExplodedMaterial {
  itemId: string;
  itemName: string;
  grossRequiredQty: number;   // 총 필요 수량
  currentStockQty: number;    // 현재 재고 수량
  safetyStockQty: number;     // 안전 재고
  inFlightQty: number;        // 입고 예정 수량
  netRequiredQty: number;     // 순 부족 수량
  moqRoundedQty: number;      // MOQ/포장단위 올림 발주 필요 수량
  leadTimeDays: number;       // 조달 소요 일수
  suggestedOrderDate: string; // 추천 발주 일자 (YYYY-MM-DD)
  preferredVendorId?: string;
  preferredVendorName?: string;
  unitPrice: number;
  estimatedCost: number;      // moqRoundedQty * unitPrice
  depth: number;
}

const MAX_DEPTH = 10; // Max Depth 가드 (무한 재귀 방지)

export function explodeBOM(
  rootNodes: BOMNode[],
  targetOrderQty: number,
  targetDueDate: string = kstDateStringAfterDays(14)
): {
  materials: ExplodedMaterial[];
  hasCircularRef: boolean;
  totalEstimatedCost: number;
  cycleItems: string[];
} {
  const map: Record<string, ExplodedMaterial> = {};
  const remainingStock = new Map<string, number>();
  const safetyStockApplied = new Set<string>();
  const ancestorStack = new Set<string>();
  const cycleItems: string[] = [];
  let hasCircularRef = false;

  const dueDateObj = targetDueDate ? new Date(targetDueDate) : new Date();

  function traverse(nodes: BOMNode[], currentDepth: number, parentMultiplier: number) {
    if (currentDepth > MAX_DEPTH) {
      console.warn(`[MRP Engine Warning] Max depth limit (${MAX_DEPTH}) reached.`);
      return;
    }

    for (const node of nodes) {
      if (ancestorStack.has(node.itemId)) {
        console.error(`[MRP Engine Error] Circular reference detected at item: ${node.itemId}`);
        hasCircularRef = true;
        if (!cycleItems.includes(node.itemId)) {
          cycleItems.push(node.itemId);
        }
        continue;
      }

      ancestorStack.add(node.itemId);

      if (!remainingStock.has(node.itemId)) {
        remainingStock.set(node.itemId, (node.currentStock || 0) + (node.inFlightQty || 0));
      }

      let safetyToAdd = 0;
      if (!safetyStockApplied.has(node.itemId)) {
        safetyToAdd = node.safetyStock || 0;
        safetyStockApplied.add(node.itemId);
      }

      const pathGrossQty = node.qtyPerParent * parentMultiplier;
      const neededForPath = pathGrossQty + safetyToAdd;
      const currentAvail = remainingStock.get(node.itemId) || 0;

      let netForPath = 0;
      if (currentAvail >= neededForPath) {
        remainingStock.set(node.itemId, currentAvail - neededForPath);
        netForPath = 0;
      } else {
        netForPath = neededForPath - currentAvail;
        remainingStock.set(node.itemId, 0);
      }

      const leadTime = node.leadTimeDays ?? 3;
      const moq = node.moq ?? 1;
      const packSize = node.packSize ?? 1;
      const unitPrice = node.unitPrice ?? 0;
      const currentStock = node.currentStock ?? 0;
      const safetyStock = node.safetyStock ?? 0;
      const inFlight = node.inFlightQty ?? 0;

      const suggestedOrderDate = kstDateStringAfterDays(-leadTime, dueDateObj);

      if (!map[node.itemId]) {
        map[node.itemId] = {
          itemId: node.itemId,
          itemName: node.itemName,
          grossRequiredQty: pathGrossQty,
          currentStockQty: currentStock,
          safetyStockQty: safetyStock,
          inFlightQty: inFlight,
          netRequiredQty: 0,
          moqRoundedQty: 0,
          leadTimeDays: leadTime,
          suggestedOrderDate,
          preferredVendorId: node.preferredVendorId,
          preferredVendorName: node.preferredVendorName,
          unitPrice,
          estimatedCost: 0,
          depth: currentDepth,
        };
      } else {
        map[node.itemId].grossRequiredQty += pathGrossQty;
        if (currentDepth < map[node.itemId].depth) {
          map[node.itemId].depth = currentDepth;
        }
      }

      const totalGross = map[node.itemId].grossRequiredQty;
      const totalStock = map[node.itemId].currentStockQty + map[node.itemId].inFlightQty;
      const totalSafety = map[node.itemId].safetyStockQty;
      const overallNet = Math.max(0, totalGross + totalSafety - totalStock);

      map[node.itemId].netRequiredQty = overallNet;

      let roundedQty = 0;
      if (overallNet > 0) {
        const afterMoq = Math.max(overallNet, moq);
        roundedQty = Math.ceil(afterMoq / packSize) * packSize;
      }
      map[node.itemId].moqRoundedQty = roundedQty;
      map[node.itemId].estimatedCost = roundedQty * map[node.itemId].unitPrice;

      if (netForPath > 0 && node.children && node.children.length > 0) {
        traverse(node.children, currentDepth + 1, netForPath);
      }

      ancestorStack.delete(node.itemId);
    }
  }

  traverse(rootNodes, 1, targetOrderQty);

  const materials = Object.values(map);
  const totalEstimatedCost = materials.reduce((sum, it) => sum + it.estimatedCost, 0);

  return {
    materials,
    hasCircularRef,
    totalEstimatedCost,
    cycleItems,
  };
}
