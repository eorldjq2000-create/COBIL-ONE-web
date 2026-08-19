export interface CanonicalItemIdentifier {
  canonicalCode: string; // 단일 표준 품목 식별자
  matCode: string;       // 생산/BOM 마스터 키 (Companies/{cc}/Items/{matCode})
  skuCode: string;       // 창고/물류 SKU 키 (Inventory_Lists/{whId}/Items)
  itemName: string;      // 품목명
  spec?: string;         // 규격
  unit?: string;         // 단위 (EA, BOX, KG 등)
}

export interface CanonicalLotIdentifier {
  canonicalLotId: string; // 내부 LOT 문서 ID (InventoryLots/{lot_id})
  lotNumber: string;      // 외부/EDI856 추적 로트번호 (예: LOT-20260819-001)
  expirationDate?: string;
  manufactureDate?: string;
}

/**
 * 다양한 모듈(생산, 창고, 영업, EDI)에서 유입되는 품목 데이터를 단일 표준 규격으로 정규화합니다.
 */
export function normalizeItemIdentifier(rawItem: any): CanonicalItemIdentifier {
  if (!rawItem || typeof rawItem !== 'object') {
    return {
      canonicalCode: 'UNKNOWN',
      matCode: 'UNKNOWN',
      skuCode: 'UNKNOWN',
      itemName: '미지정 품목',
    };
  }

  const matCode = String(
    rawItem.matCode ||
    rawItem.mat_code ||
    rawItem.material_code ||
    rawItem.item_code ||
    rawItem.itemId ||
    rawItem.id ||
    rawItem.sku_code ||
    ''
  ).trim();

  const skuCode = String(
    rawItem.sku_code ||
    rawItem.skuCode ||
    rawItem.item_code ||
    rawItem.itemId ||
    rawItem.matCode ||
    rawItem.id ||
    ''
  ).trim();

  const canonicalCode = matCode || skuCode || 'UNKNOWN';

  const itemName = String(
    rawItem.item_name ||
    rawItem.itemName ||
    rawItem.name ||
    rawItem.matName ||
    rawItem.description ||
    canonicalCode
  ).trim();

  return {
    canonicalCode,
    matCode: matCode || canonicalCode,
    skuCode: skuCode || canonicalCode,
    itemName: itemName || '미지정 품목',
    spec: rawItem.spec || rawItem.specification || rawItem.size || undefined,
    unit: rawItem.unit || rawItem.uom || 'EA',
  };
}

/**
 * LOT 내부 ID(InventoryLots)와 외부 EDI856/라벨 로트번호를 표준 규격으로 매핑합니다.
 */
export function normalizeLotIdentifier(rawLot: any): CanonicalLotIdentifier {
  if (!rawLot || typeof rawLot !== 'object') {
    return {
      canonicalLotId: 'LOT-DEFAULT',
      lotNumber: 'LOT-DEFAULT',
    };
  }

  const canonicalLotId = String(
    rawLot.lot_id ||
    rawLot.lotId ||
    rawLot.id ||
    rawLot.lot_number ||
    rawLot.lotNo ||
    'LOT-DEFAULT'
  ).trim();

  const lotNumber = String(
    rawLot.lot_number ||
    rawLot.lotNo ||
    rawLot.lot_id ||
    rawLot.lotId ||
    canonicalLotId
  ).trim();

  return {
    canonicalLotId: canonicalLotId || 'LOT-DEFAULT',
    lotNumber: lotNumber || 'LOT-DEFAULT',
    expirationDate: rawLot.expiration_date || rawLot.expireDate || rawLot.expDate || undefined,
    manufactureDate: rawLot.manufacture_date || rawLot.mfgDate || undefined,
  };
}
