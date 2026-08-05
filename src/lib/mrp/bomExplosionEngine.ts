export interface BOMNode {
  itemId: string;
  itemName: string;
  qtyPerParent: number;
  unitPrice: number;
  currentStock: number;
  children?: BOMNode[];
}

export interface ExplodedMaterial {
  itemId: string;
  itemName: string;
  grossRequiredQty: number; // 총 필요 수량
  currentStockQty: number;  // 현재 재고 수량
  netRequiredQty: number;    // 부족 수량 (발주 필요 수량)
  unitPrice: number;
  estimatedCost: number;     // 예상 소요 금액
  depth: number;
}

const MAX_DEPTH = 10; // Max Depth 가드 (무한 재귀 방지)

export function explodeBOM(
  rootNodes: BOMNode[],
  targetOrderQty: number
): { materials: ExplodedMaterial[]; hasCircularRef: boolean } {
  const map: Record<string, ExplodedMaterial> = {};
  const visited = new Set<string>();
  let hasCircularRef = false;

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
      const netQty = Math.max(0, requiredQty - node.currentStock);

      if (!map[node.itemId]) {
        map[node.itemId] = {
          itemId: node.itemId,
          itemName: node.itemName,
          grossRequiredQty: requiredQty,
          currentStockQty: node.currentStock,
          netRequiredQty: netQty,
          unitPrice: node.unitPrice,
          estimatedCost: netQty * node.unitPrice,
          depth: currentDepth,
        };
      } else {
        map[node.itemId].grossRequiredQty += requiredQty;
        const newNetQty = Math.max(0, map[node.itemId].grossRequiredQty - map[node.itemId].currentStockQty);
        map[node.itemId].netRequiredQty = newNetQty;
        map[node.itemId].estimatedCost = newNetQty * map[node.itemId].unitPrice;
      }

      if (node.children && node.children.length > 0) {
        traverse(node.children, currentDepth + 1, requiredQty);
      }

      visited.delete(node.itemId);
    }
  }

  traverse(rootNodes, 1, targetOrderQty);

  return {
    materials: Object.values(map),
    hasCircularRef,
  };
}
