import { assertAvailable } from '@/lib/inventory/availableQty';
import { matchInventoryItem } from '@/lib/production/matchInventoryItem';
import { assertLotsAllowed, readLotOutCtx, lotPlanFromBody } from '@/lib/inventory/lots/wireLotOut';
import type { InventoryDocItem, RawMaterialItem } from './executeProductionComplete.parts';

export interface MaterialMatchedRow {
  invItem: InventoryDocItem;
  decreaseQty: number;
  matName: string;
}

export interface AggregatedMaterial {
  invItem: InventoryDocItem;
  totalDecrease: number;
  rows: Array<{ matName: string; decreaseQty: number }>;
  rawLots?: any;
  lotPlan?: { consumes: Array<{ lot_id: string; qty: number }>; unassigned_qty: number };
  lotCtx?: { lots: any[]; truncated?: boolean };
}

/**
 * 줄 단위 자재 매칭 결과를 품목 ID별로 집계하여 첫 등장 순서를 보존한 채 반환하는 순수 함수
 */
export function aggregateMaterials(rows: MaterialMatchedRow[]): AggregatedMaterial[] {
  const map = new Map<string, AggregatedMaterial>();
  for (const row of rows) {
    const existing = map.get(row.invItem.id);
    if (!existing) {
      map.set(row.invItem.id, {
        invItem: row.invItem,
        totalDecrease: row.decreaseQty,
        rows: [{ matName: row.matName, decreaseQty: row.decreaseQty }],
      });
    } else {
      existing.totalDecrease += row.decreaseQty;
      existing.rows.push({ matName: row.matName, decreaseQty: row.decreaseQty });
    }
  }
  return Array.from(map.values());
}

/**
 * 품목별 합계 수량을 기준으로 보류 재고(assertAvailable) 및 총 소요량 대비 재고 부족 여부를 검사
 */
export function validateAggregatedMaterials(aggregated: AggregatedMaterial[]): void {
  for (const agg of aggregated) {
    const firstMatName = agg.rows[0]?.matName || agg.invItem.item_name || '';
    if (Number(agg.invItem.qc_hold_qty || 0) > 0) {
      assertAvailable(agg.invItem, agg.totalDecrease, firstMatName);
    }
    if ((agg.invItem.quantity || 0) < agg.totalDecrease) {
      throw new Error(`[${firstMatName}] 자재가 부족합니다. (현재: ${agg.invItem.quantity || 0}, 필요: ${agg.totalDecrease})`);
    }
  }
}

/**
 * 투입 자재 목록 검증·재고 매칭·집계 및 가용량 검증을 순차 수행
 */
export function processMaterials({
  rawMats,
  inventoryDocs,
  targetWhId,
  targetWhName,
  materialLots,
}: {
  rawMats: RawMaterialItem[];
  inventoryDocs: InventoryDocItem[];
  targetWhId: string;
  targetWhName: string;
  materialLots?: any[];
}): AggregatedMaterial[] {
  const matchedRows: MaterialMatchedRow[] = [];
  for (const rm of rawMats) {
    const matName = String(rm.name || rm.raw_material_name || rm.item_name || '').trim();
    const reqQty = Number(rm.required_qty ?? rm.required_quantity ?? rm.qty);
    if (!matName || isNaN(reqQty) || reqQty < 0) {
      throw new Error("VALIDATION_ERROR: 자재 항목의 이름 또는 소요량이 유효하지 않습니다.");
    }
    if (reqQty === 0) continue;

    const matSku = rm.sku_code || (
      rm.raw_material_id && rm.raw_material_id !== matName ? rm.raw_material_id : undefined
    );
    const invItem = matchInventoryItem(inventoryDocs, { sku_code: matSku, name: matName });
    if (!invItem) throw new Error(`[${matName}] 자재가 ${targetWhName || targetWhId} 창고에 존재하지 않습니다.`);
    matchedRows.push({ invItem, decreaseQty: reqQty, matName });
  }

  const aggregated = aggregateMaterials(matchedRows);
  validateAggregatedMaterials(aggregated);

  if (materialLots) {
    for (const agg of aggregated) {
      const entry = materialLots.find((m: any) => m && (m.item_id === agg.invItem.id || m.itemId === agg.invItem.id));
      if (entry) {
        agg.rawLots = entry.lots;
        const rawLine = {
          ...entry,
          ...(entry.unassigned_qty !== undefined && entry.lot_unassigned_qty === undefined ? { lot_unassigned_qty: entry.unassigned_qty } : {}),
        };
        agg.lotPlan = lotPlanFromBody(entry.lots, rawLine);
      }
    }
  }

  return aggregated;
}

/**
 * 트랜잭션 읽기 단계에서 각 자재 품목의 LOT 컨텍스트를 읽고 검증
 */
export async function attachMaterialsLots(
  tx: any,
  db: any,
  cc: string,
  whId: string,
  aggregated: AggregatedMaterial[]
): Promise<void> {
  for (const agg of aggregated) {
    assertLotsAllowed(agg.invItem, agg.rawLots);
    agg.lotCtx = await readLotOutCtx(tx, db, cc, whId, agg.invItem.id, agg.invItem);
  }
}
