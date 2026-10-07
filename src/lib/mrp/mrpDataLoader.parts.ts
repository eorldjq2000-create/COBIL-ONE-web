import type { DocumentReference } from 'firebase-admin/firestore';
import type { BOMNode } from './bomExplosionEngine';
import type { CompanyItem } from '../inventory/companyItems';
import { availableOf } from '../inventory/availableQty';
import { matchInventoryItem } from '../production/matchInventoryItem';

export interface MrpInputFlags {
  cycleProductCodes: string[];
  unmatchedItems: string[];
  openPoTruncated: boolean;
  unresolvedVendorItems: string[];
  leadTimeAssumedItems: string[];
}

export interface LoadMrpInputParams {
  productKey: string;
  qty?: number;
}

export interface LoadMrpInputResult {
  root: BOMNode | null;
  flags: MrpInputFlags;
  readCount: number;
}

export interface RawMaterial {
  name: string;
  qty?: number;
  unit?: string;
  sku_code?: string;
  price?: number;
  safety_stock?: number;
  lead_time_days?: number;
  moq?: number;
  preferred_vendor_id?: string;
  vendor_id?: string;
  [key: string]: unknown;
}

export interface OpenPoItem {
  sku?: string;
  name?: string;
  qty: number;
}

export const CLOSED_PO_STATUSES = new Set(['RECEIVED', 'COMPLETED', 'CANCELLED', 'CANCELED', 'REJECTED']);
export const MAX_DEPTH = 6;

export function buildWarehouseMap(companyItems: CompanyItem[]): Map<string, Array<Record<string, unknown>>> {
  const map = new Map<string, Array<Record<string, unknown>>>();
  for (const it of companyItems) {
    const whKey = it.listId || (it.data?.warehouse_id as string) || it.id;
    let list = map.get(whKey);
    if (!list) {
      list = [];
      map.set(whKey, list);
    }
    const d = (it.data || it) as Record<string, unknown>;
    list.push({
      id: it.id,
      sku_code: typeof d.sku_code === 'string' ? d.sku_code : undefined,
      item_name: typeof d.item_name === 'string' ? d.item_name : undefined,
      name: typeof d.name === 'string' ? d.name : undefined,
      quantity: typeof d.quantity === 'number' ? d.quantity : Number(d.quantity) || 0,
      qc_hold_qty: typeof d.qc_hold_qty === 'number' ? d.qc_hold_qty : Number(d.qc_hold_qty) || 0,
      ...d,
    });
  }
  return map;
}

export function findInventoryMatches(
  warehouseMap: Map<string, Array<Record<string, unknown>>>,
  sku?: string,
  name?: string
): Array<Record<string, unknown>> {
  const matches: Array<Record<string, unknown>> = [];
  const target = { sku_code: sku || null, name: name || null };
  for (const items of warehouseMap.values()) {
    const match = matchInventoryItem(items as any[], target, { allowNotFound: true });
    if (match) matches.push(match as Record<string, unknown>);
  }
  return matches;
}

export function computeInFlight(openPoItems: OpenPoItem[], sku?: string, name?: string): number {
  const normSku = sku ? sku.replace(/\s+/g, '').toUpperCase() : '';
  const normName = name ? name.trim() : '';
  let total = 0;
  for (const poi of openPoItems) {
    if (normSku && poi.sku) {
      if (poi.sku === normSku) total += poi.qty;
    } else if (normName && poi.name && poi.name === normName) {
      total += poi.qty;
    }
  }
  return total;
}

export function resolveStock(
  matches: Array<Record<string, unknown>>,
  itemKey: string,
  flags: MrpInputFlags
): number {
  if (matches.length > 0) return matches.reduce((sum, it) => sum + availableOf(it), 0);
  if (!flags.unmatchedItems.includes(itemKey)) flags.unmatchedItems.push(itemKey);
  return 0;
}

export async function loadOpenPoItems(
  companyRef: DocumentReference,
  flags: MrpInputFlags
): Promise<{ openPoItems: OpenPoItem[]; poReadCount: number }> {
  let poReadCount = 0;
  const poSnap = await companyRef.collection('PurchaseOrders').limit(200).get();
  poReadCount += poSnap.empty ? 0 : poSnap.docs.length;
  if (!poSnap.empty && poSnap.docs.length >= 200) flags.openPoTruncated = true;

  const openPoItems: OpenPoItem[] = [];
  if (!poSnap.empty) {
    for (const poDoc of poSnap.docs) {
      const st = String(poDoc.data()?.status || '').toUpperCase().trim();
      if (CLOSED_PO_STATUSES.has(st)) continue;
      const itemsSnap = await poDoc.ref.collection('Items').get();
      poReadCount += itemsSnap.empty ? 0 : itemsSnap.docs.length;
      if (!itemsSnap.empty) {
        for (const itDoc of itemsSnap.docs) {
          const d = itDoc.data() || {};
          const q = Number(d.quantity ?? d.qty ?? d.order_qty ?? 0) || 0;
          if (q > 0) {
            openPoItems.push({
              sku: d.sku_code || d.item_id ? String(d.sku_code || d.item_id).replace(/\s+/g, '').toUpperCase() : undefined,
              name: d.item_name || d.name ? String(d.item_name || d.name).trim() : undefined,
              qty: q,
            });
          }
        }
      }
    }
  }
  return { openPoItems, poReadCount };
}

export function resolveItemAttributes(
  matches: Array<Record<string, unknown>>,
  m: RawMaterial,
  itemKey: string,
  flags: MrpInputFlags
) {
  const pMatch = matches.find((it) => it.purchase_price != null || it.cost_price != null || it.price != null);
  const rawPrice = pMatch ? (pMatch.purchase_price ?? pMatch.cost_price ?? pMatch.price) : m.price;
  const numPrice = Number(rawPrice);
  const unitPrice = !isNaN(numPrice) && numPrice > 0 ? numPrice : 0;

  const sMatch = matches.find((it) => it.safety_stock != null);
  const rawSafety = sMatch ? sMatch.safety_stock : m.safety_stock;
  const numSafety = Number(rawSafety);
  const safetyStock = !isNaN(numSafety) && numSafety > 0 ? numSafety : 0;

  const ltMatch = matches.find((it) => it.lead_time_days != null || it.moq != null);
  const lt = ltMatch ? Number(ltMatch.lead_time_days) : Number(m.lead_time_days);
  const mq = ltMatch ? Number(ltMatch.moq) : Number(m.moq);
  const validLt = !isNaN(lt) && lt > 0;
  const validMq = !isNaN(mq) && mq > 0;
  const leadTimeDays = validLt ? lt : 7;
  const moq = validMq ? mq : 1;
  if (!validLt || !validMq) {
    if (!flags.leadTimeAssumedItems.includes(itemKey)) flags.leadTimeAssumedItems.push(itemKey);
  }

  const vMatch = matches.find((it) => it.preferred_vendor_id || it.vendor_id);
  const vendorId = vMatch
    ? String(vMatch.preferred_vendor_id || vMatch.vendor_id || '').trim()
    : String(m.preferred_vendor_id || m.vendor_id || '').trim();

  return { unitPrice, safetyStock, leadTimeDays, moq, vendorId };
}
