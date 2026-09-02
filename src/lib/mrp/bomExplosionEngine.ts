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
): { materials: ExplodedMaterial[]; hasCircularRef: boolean; totalEstimatedCost: number } {
  const map: Record<string, ExplodedMaterial> = {};
  const visited = new Set<string>();
  let hasCircularRef = false;

  const targetDateObj = new Date(targetDueDate);

  function traverse(nodes: BOMNode[], currentDepth: number, parentMultiplier: number) {
    if (currentDepth > MAX_DEPTH) {
      console.warn(`[MRP Engine Warning] Max depth limit (${MAX_DEPTH}) reached.`);
      return;
    }

    for (const node of nodes) {
      if (visited.has(node.itemId)) {
        console.error(`[MRP Engine Error] Circular reference detected at item: ${node.itemId}`);
        hasCircularRef = true;
        continue;
      }

      visited.add(node.itemId);

      const requiredQty = node.qtyPerParent * parentMultiplier;
      const safetyStock = node.safetyStock || 0;
      const inFlight = node.inFlightQty || 0;
      const currentStock = node.currentStock || 0;
      const leadTime = node.leadTimeDays || 3;
      const moq = node.moq || 1;
      const packSize = node.packSize || 1;

      // 순소요량(Net Req) = (총 필요량 + 안전재고) - (현재고 + 입고예정)
      const rawNetQty = Math.max(0, (requiredQty + safetyStock) - (currentStock + inFlight));

      // MOQ 및 패키지 단위 올림 계산
      let roundedQty = 0;
      if (rawNetQty > 0) {
        const afterMoq = Math.max(rawNetQty, moq);
        roundedQty = Math.ceil(afterMoq / packSize) * packSize;
      }

      // 발주 추천일자 = 목표완료일 - 리드타임
      const orderDateObj = new Date(targetDateObj.getTime() - leadTime * 86400000);
      const suggestedOrderDate = orderDateObj.toISOString().slice(0, 10);

      if (!map[node.itemId]) {
        map[node.itemId] = {
          itemId: node.itemId,
          itemName: node.itemName,
          grossRequiredQty: requiredQty,
          currentStockQty: currentStock,
          safetyStockQty: safetyStock,
          inFlightQty: inFlight,
          netRequiredQty: rawNetQty,
          moqRoundedQty: roundedQty,
          leadTimeDays: leadTime,
          suggestedOrderDate,
          preferredVendorId: node.preferredVendorId,
          preferredVendorName: node.preferredVendorName,
          unitPrice: node.unitPrice || 0,
          estimatedCost: roundedQty * (node.unitPrice || 0),
          depth: currentDepth,
        };
      } else {
        map[node.itemId].grossRequiredQty += requiredQty;
        const newRawNet = Math.max(
          0,
          (map[node.itemId].grossRequiredQty + map[node.itemId].safetyStockQty) -
          (map[node.itemId].currentStockQty + map[node.itemId].inFlightQty)
        );
        map[node.itemId].netRequiredQty = newRawNet;

        let newRounded = 0;
        if (newRawNet > 0) {
          const afterMoq = Math.max(newRawNet, moq);
          newRounded = Math.ceil(afterMoq / packSize) * packSize;
        }
        map[node.itemId].moqRoundedQty = newRounded;
        map[node.itemId].estimatedCost = newRounded * map[node.itemId].unitPrice;
      }

      if (node.children && node.children.length > 0) {
        traverse(node.children, currentDepth + 1, requiredQty);
      }

      visited.delete(node.itemId);
    }
  }

  traverse(rootNodes, 1, targetOrderQty);

  const materials = Object.values(map);
  const totalEstimatedCost = materials.reduce((sum, it) => sum + it.estimatedCost, 0);

  return {
    materials,
    hasCircularRef,
    totalEstimatedCost
  };
}

