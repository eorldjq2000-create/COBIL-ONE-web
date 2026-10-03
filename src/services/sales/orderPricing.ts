import { Transaction, Firestore } from 'firebase-admin/firestore';
import { calculateLineAmount, calculateOrderAmounts, LineAmountResult } from '@/lib/sales/orderAmounts';
import { priceDocId, itemPriceKey, resolvePeriod, PricePeriod, ClientPriceDoc } from '@/lib/sales/clientPrice';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';
import type { UserRankContext } from '@/services/sales.service';

export class PriceChangedError extends Error {
  readonly code = 'PRICE_CHANGED';
  constructor(public readonly itemName: string, public readonly latestPrice: number, public readonly latestVersion?: number) {
    super(`[${itemName}] 단가가 변경되었습니다. (최신 단가: ${latestPrice.toLocaleString()}원)`);
    this.name = 'PriceChangedError';
  }
}

export class ClientNotFoundError extends Error {
  readonly code = 'CLIENT_NOT_FOUND';
  constructor(message = '해당 거래처를 찾을 수 없거나 비활성 상태입니다.') {
    super(message);
    this.name = 'ClientNotFoundError';
  }
}

export interface OrderPricingItemInput {
  item_id?: string | null;
  item_name: string;
  spec?: string;
  quantity: number;
  price?: number;
  expected_price?: number;
  price_list_version?: number;
  price_key?: string;
}

export interface SavedOrderItem extends OrderPricingItemInput {
  canonical_code: string; mat_code: string; sku_code: string; price: number; list_price: number;
  price_source: 'PRICE_LIST' | 'MASTER' | 'MANUAL' | 'QUOTATION' | 'LEGACY_UNKNOWN';
  supply_amount: number; vat: number; total_price: number; shipped_qty: number; remaining_qty: number;
}

export interface OrderPricingResult {
  itemsToSave: SavedOrderItem[];
  totalSupplyAmount: number;
  totalVat: number;
  totalOrderAmount: number;
  needsPriceApproval: boolean;
}

export async function resolveOrderPricing(params: {
  company_code: string;
  client_id: string;
  items: OrderPricingItemInput[];
  transaction: Transaction;
  db: Firestore;
  masterPrices: Map<string, number>;
  companyItemsMap: Map<string, { sku_code?: string; id?: string }>;
  todayKst: string;
  userAuth: UserRankContext;
}): Promise<OrderPricingResult> {
  const { company_code, client_id, items, transaction, db, masterPrices, companyItemsMap, todayKst, userAuth } = params;
  const role = userAuth.role || '';

  // 1. 거래처 활성 검증 (Review #6 / 간이 경로 호환)
  const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(client_id);
  const clientSnap = await transaction.get(clientRef);
  const clientExists = clientSnap.exists;
  if (clientExists) {
    const cData = clientSnap.data() as { is_deleted?: boolean; status?: string } | undefined;
    if (cData?.is_deleted || cData?.status === 'INACTIVE') {
      throw new ClientNotFoundError('비활성화되었거나 삭제된 거래처입니다.');
    }
  }

  if (items.length > 200) throw new Error('한 번에 등록 가능한 품목 수는 최대 200개입니다.');

  // 2. 단가표 문서 키 수집 및 일괄 조회 (Deduplicated getAll)
  const priceKeyByDocId = new Map<string, string>();
  const priceDocRefs = new Map<string, FirebaseFirestore.DocumentReference>();

  if (clientExists) {
    for (const it of items) {
      const hasItemId = Boolean(it.item_id);
      const master = hasItemId ? companyItemsMap.get(it.item_id!) || { id: it.item_id! } : null;
      const key = hasItemId ? itemPriceKey(master, null) : itemPriceKey(null, it.price_key);
      if (key) {
        const docId = priceDocId(client_id, key);
        priceKeyByDocId.set(docId, key);
        if (!priceDocRefs.has(docId)) {
          priceDocRefs.set(docId, db.collection('Companies').doc(company_code).collection('ClientPrices').doc(docId));
        }
      }
    }
  }

  const priceDocsMap = new Map<string, ClientPriceDoc>();
  if (priceDocRefs.size > 0) {
    const refs = Array.from(priceDocRefs.values());
    const snaps = await Promise.all(refs.map((ref) => transaction.get(ref)));
    for (const snap of snaps) {
      if (snap.exists) priceDocsMap.set(snap.id, { ...(snap.data() as ClientPriceDoc), id: snap.id });
    }
  }

  // 3. 품목별 단가 및 승인 여부 판정
  let needsPriceApproval = false;
  let totalSupplyAmount = 0;
  let totalVat = 0;

  const itemsToSave: SavedOrderItem[] = items.map((it) => {
    const hasItemId = Boolean(it.item_id);
    const master = hasItemId ? companyItemsMap.get(it.item_id!) || { id: it.item_id! } : null;
    const key = hasItemId ? itemPriceKey(master, null) : itemPriceKey(null, it.price_key);
    const docId = (clientExists && key) ? priceDocId(client_id, key) : null;
    const priceDoc = docId ? priceDocsMap.get(docId) : null;
    const period = resolvePeriod(priceDoc?.periods, todayKst);
    const masterPrice = it.item_id ? masterPrices.get(it.item_id) || 0 : 0;
    const listPrice = period ? period.unit_price : masterPrice;

    // Item 7: expected_price 는 기간 유무와 무관하게 listPrice 와 비교 (기간이 사라졌으면 409)
    if (it.expected_price !== undefined && it.expected_price !== listPrice) {
      throw new PriceChangedError(it.item_name, listPrice, period?.version);
    }
    if (it.price_list_version !== undefined && (!period || it.price_list_version !== period.version)) {
      throw new PriceChangedError(it.item_name, listPrice, period?.version);
    }

    let finalPrice = 0;
    let source: 'PRICE_LIST' | 'MASTER' | 'MANUAL' | 'QUOTATION' | 'LEGACY_UNKNOWN' = 'MASTER';
    let version: number | undefined;

    // Item 7: 단가표 기간이 있으면 마스터가와 같은 요청도 period.unit_price·PRICE_LIST 로 교정
    if (period) {
      if (it.price === undefined || it.price === period.unit_price || (masterPrice > 0 && it.price === masterPrice)) {
        finalPrice = period.unit_price;
        source = 'PRICE_LIST';
        version = period.version;
      } else {
        finalPrice = it.price;
        source = 'MANUAL';
        if (role !== 'master' && role !== 'admin' && role !== 'MANAGER') needsPriceApproval = true;
      }
    } else if (it.item_id) {
      if (it.price === undefined || it.price === masterPrice) {
        finalPrice = masterPrice;
        source = 'MASTER';
      } else {
        finalPrice = it.price;
        source = 'MANUAL';
        if (role !== 'master' && role !== 'admin' && role !== 'MANAGER') needsPriceApproval = true;
      }
    } else {
      finalPrice = it.price ?? 0;
      source = 'MANUAL';
      if (role !== 'master' && role !== 'admin' && role !== 'MANAGER') needsPriceApproval = true;
    }

    const lineCalc = calculateLineAmount({ quantity: it.quantity, unit_price: finalPrice });
    totalSupplyAmount += lineCalc.supply_amount;
    totalVat += lineCalc.vat;

    const canonical = normalizeItemIdentifier({
      item_id: it.item_id ?? null,
      itemName: it.item_name,
      spec: it.spec,
    });

    const isF = !hasItemId && Boolean(key && key.startsWith('F:'));

    return {
      item_id: it.item_id ?? null,
      item_name: it.item_name,
      spec: it.spec || '',
      quantity: it.quantity,
      canonical_code: canonical.canonicalCode,
      mat_code: canonical.matCode,
      sku_code: canonical.skuCode,
      price: finalPrice,
      supply_amount: lineCalc.supply_amount,
      vat: lineCalc.vat,
      total_price: lineCalc.total_amount,
      shipped_qty: 0,
      remaining_qty: it.quantity,
      price_source: source,
      list_price: listPrice,
      ...(version !== undefined ? { price_list_version: version } : {}),
      ...(isF ? { price_key: key! } : {}),
    };
  });

  const totalOrderAmount = totalSupplyAmount + totalVat;
  return { itemsToSave, totalSupplyAmount, totalVat, totalOrderAmount, needsPriceApproval };
}
