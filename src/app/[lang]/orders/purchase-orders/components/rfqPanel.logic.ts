import type {
  RfqComparisonResult,
  EvaluatedVendorComparison,
} from '@/lib/purchase/rfqCompare';
import {
  requiresReason,
  validateAwardReason,
} from '@/lib/purchase/rfqCompare';
import {
  isValidStrictDateString,
  isFutureOrTodayKst,
} from '@/lib/purchase/purchaseRequest.schema';

export { requiresReason, validateAwardReason };

export interface RfqItemModel {
  item_id: string;
  item_name?: string;
  spec?: string;
  quantity?: number;
  [key: string]: unknown;
}

export interface RfqVendorModel {
  vendor_id: string;
  vendor_name?: string;
  [key: string]: unknown;
}

export interface VendorItemPriceInfo {
  unit_price: number | null;
  isLowest: boolean;
  quoted: boolean;
}

export interface RfqCompareRowModel {
  item_id: string;
  item_name: string;
  spec: string;
  quantity: number;
  lowestUnitPrice: number | null;
  vendorPrices: Record<string, VendorItemPriceInfo>;
}

export interface RfqVendorSummaryModel {
  vendor_id: string;
  vendor_name: string;
  total: number;
  complete: boolean;
  quotedItemCount: number;
  isLowestTotal: boolean;
}

export interface RfqCompareViewModel {
  rows: RfqCompareRowModel[];
  vendorSummaries: RfqVendorSummaryModel[];
  lowestVendorId: string | null;
  hasQuotes: boolean;
}

export function buildRfqCompareViewModel(
  items: RfqItemModel[],
  vendors: RfqVendorModel[],
  comparison: RfqComparisonResult | null | undefined
): RfqCompareViewModel {
  const comp = comparison ?? {
    rfqItemCount: items.length,
    items: [],
    vendors: [],
    lowestVendorId: null,
  };

  const itemSummaryMap = new Map(comp.items.map((it) => [it.item_id, it]));
  const vendorCompMap = new Map<string, EvaluatedVendorComparison>(
    comp.vendors.map((v) => [v.vendor_id, v])
  );

  const vendorNameMap = new Map(vendors.map((v) => [v.vendor_id, v.vendor_name || v.vendor_id]));

  const rows: RfqCompareRowModel[] = items.map((it) => {
    const itId = it.item_id.trim();
    const itSummary = itemSummaryMap.get(itId);
    const lowestPrice = itSummary?.lowestUnitPrice ?? null;

    const vendorPrices: Record<string, VendorItemPriceInfo> = {};
    for (const v of vendors) {
      const vId = v.vendor_id.trim();
      const vComp = vendorCompMap.get(vId);
      const line = vComp?.lines.find((l) => l.item_id === itId);

      if (line && typeof line.unit_price === 'number' && line.unit_price > 0) {
        vendorPrices[vId] = {
          unit_price: line.unit_price,
          isLowest: line.isLowest,
          quoted: true,
        };
      } else {
        vendorPrices[vId] = {
          unit_price: null,
          isLowest: false,
          quoted: false,
        };
      }
    }

    return {
      item_id: itId,
      item_name: it.item_name || itId,
      spec: it.spec || '',
      quantity: typeof it.quantity === 'number' && it.quantity > 0 ? it.quantity : 1,
      lowestUnitPrice: lowestPrice,
      vendorPrices,
    };
  });

  const vendorSummaries: RfqVendorSummaryModel[] = vendors.map((v) => {
    const vId = v.vendor_id.trim();
    const vComp = vendorCompMap.get(vId);
    const total = vComp?.total ?? 0;
    const complete = vComp?.complete ?? false;
    const quotedCount = vComp?.quotedItemCount ?? 0;
    const isLowestTotal = Boolean(comp.lowestVendorId && comp.lowestVendorId === vId);

    return {
      vendor_id: vId,
      vendor_name: vendorNameMap.get(vId) || vId,
      total,
      complete,
      quotedItemCount: quotedCount,
      isLowestTotal,
    };
  });

  const hasQuotes = comp.vendors.some((v) => v.quotedItemCount > 0);

  return {
    rows,
    vendorSummaries,
    lowestVendorId: comp.lowestVendorId,
    hasQuotes,
  };
}

export function checkNeedsReason(
  vendorId: string | null | undefined,
  comparison: RfqComparisonResult | null | undefined
): boolean {
  if (!vendorId || !comparison) return true;
  return requiresReason(vendorId, comparison);
}

export function canAwardVendor(params: {
  rfqStatus?: string;
  selectedVendorId?: string | null;
  vendorSummary?: RfqVendorSummaryModel | null;
  needsReason: boolean;
  reason?: string;
  expectedDate?: string;
}): boolean {
  if (params.rfqStatus !== 'OPEN') return false;
  if (!params.selectedVendorId) return false;
  if (!params.vendorSummary || !params.vendorSummary.complete) return false;
  if (params.vendorSummary.vendor_id !== params.selectedVendorId) return false;

  const dateStr = params.expectedDate || '';
  if (!isValidStrictDateString(dateStr) || !isFutureOrTodayKst(dateStr)) return false;

  if (params.needsReason && !validateAwardReason(params.reason)) {
    return false;
  }

  return true;
}
