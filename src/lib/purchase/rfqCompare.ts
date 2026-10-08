export interface RfqItemReference {
  item_id: string;
  quantity?: number;
  [key: string]: unknown;
}

export interface VendorQuoteLine {
  item_id: string;
  unit_price: number;
  [key: string]: unknown;
}

export interface VendorQuoteInput {
  vendor_id: string;
  lines: VendorQuoteLine[];
  [key: string]: unknown;
}

export interface EvaluatedQuoteLine {
  item_id: string;
  unit_price: number;
  isLowest: boolean;
}

export interface EvaluatedVendorComparison {
  vendor_id: string;
  total: number;
  complete: boolean;
  quotedItemCount: number;
  lines: EvaluatedQuoteLine[];
}

export interface ItemLowestPriceSummary {
  item_id: string;
  lowestUnitPrice: number | null;
  lowestVendorIds: string[];
}

export interface RfqComparisonResult {
  rfqItemCount: number;
  items: ItemLowestPriceSummary[];
  vendors: EvaluatedVendorComparison[];
  lowestVendorId: string | null;
}

/**
 * RFQ 품목과 벤더별 견적을 비교하여
 * 벤더별 합계, 완료 여부, 품목별 최저가 및 종합 최저가 벤더를 산출한다.
 */
export function compareQuotes(
  rfqItems: RfqItemReference[],
  quotes: VendorQuoteInput[]
): RfqComparisonResult {
  const rfqItemMap = new Map<string, number>();
  for (const item of rfqItems) {
    const trimmed = item.item_id.trim();
    rfqItemMap.set(trimmed, typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1);
  }
  const rfqIdList = Array.from(rfqItemMap.keys());

  // 1. 품목별 최저가 탐색
  const itemPrices = new Map<string, Array<{ vendor_id: string; unit_price: number }>>();
  for (const q of quotes) {
    for (const l of q.lines) {
      const trimmedId = l.item_id.trim();
      if (!rfqItemMap.has(trimmedId)) continue;
      if (typeof l.unit_price !== 'number' || l.unit_price <= 0) continue;
      const arr = itemPrices.get(trimmedId) ?? [];
      arr.push({ vendor_id: q.vendor_id.trim(), unit_price: l.unit_price });
      itemPrices.set(trimmedId, arr);
    }
  }

  const itemsSummary: ItemLowestPriceSummary[] = rfqIdList.map((itemId) => {
    const candidates = itemPrices.get(itemId) ?? [];
    if (candidates.length === 0) {
      return { item_id: itemId, lowestUnitPrice: null, lowestVendorIds: [] };
    }
    const minPrice = Math.min(...candidates.map((c) => c.unit_price));
    const lowestVendors = candidates
      .filter((c) => c.unit_price === minPrice)
      .map((c) => c.vendor_id);
    return { item_id: itemId, lowestUnitPrice: minPrice, lowestVendorIds: lowestVendors };
  });

  const lowestPriceMap = new Map<string, number | null>();
  for (const s of itemsSummary) {
    lowestPriceMap.set(s.item_id, s.lowestUnitPrice);
  }

  // 2. 벤더별 견적 평가
  const vendorResults: EvaluatedVendorComparison[] = quotes.map((q) => {
    const vId = q.vendor_id.trim();
    const quotedItems = new Set<string>();
    let total = 0;

    const evaluatedLines: EvaluatedQuoteLine[] = [];
    for (const l of q.lines) {
      const trimmedId = l.item_id.trim();
      if (!rfqItemMap.has(trimmedId)) continue;
      if (typeof l.unit_price !== 'number' || l.unit_price <= 0) continue;

      quotedItems.add(trimmedId);
      const qty = rfqItemMap.get(trimmedId) ?? 1;
      total += l.unit_price * qty;

      const lowestPrice = lowestPriceMap.get(trimmedId);
      const isLowest = lowestPrice !== null && l.unit_price === lowestPrice;
      evaluatedLines.push({
        item_id: trimmedId,
        unit_price: l.unit_price,
        isLowest,
      });
    }

    const complete = rfqIdList.length > 0 && rfqIdList.every((id) => quotedItems.has(id));

    return {
      vendor_id: vId,
      total,
      complete,
      quotedItemCount: quotedItems.size,
      lines: evaluatedLines,
    };
  });

  // 3. lowestVendorId 결정 (complete인 벤더 중에서만 선출, 동률 시 vendor_id 사전순)
  const completeVendors = vendorResults.filter((v) => v.complete);
  let lowestVendorId: string | null = null;

  if (completeVendors.length > 0) {
    completeVendors.sort((a, b) => {
      if (a.total !== b.total) {
        return a.total - b.total;
      }
      return a.vendor_id.localeCompare(b.vendor_id);
    });
    lowestVendorId = completeVendors[0].vendor_id;
  }

  return {
    rfqItemCount: rfqIdList.length,
    items: itemsSummary,
    vendors: vendorResults,
    lowestVendorId,
  };
}

/**
 * Q2: 낙찰 거래처가 complete 최저가 벤더가 아닐 경우 사유 입력 필수
 */
export function requiresReason(
  awardVendorId: string,
  result: RfqComparisonResult
): boolean {
  if (!result.lowestVendorId) {
    return true;
  }
  return awardVendorId.trim() !== result.lowestVendorId.trim();
}

/**
 * 낙찰 사유 검증 (최소 5자 이상 필수)
 */
export function validateAwardReason(reason?: string | null): boolean {
  if (!reason) return false;
  return reason.trim().length >= 5;
}
