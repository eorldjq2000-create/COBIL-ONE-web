import type { Firestore } from 'firebase-admin/firestore';
import type { BOMNode } from './bomExplosionEngine';
import { listCompanyItems } from '../inventory/companyItems';
import { availableOf } from '../inventory/availableQty';
import {
  type MrpInputFlags,
  type LoadMrpInputParams,
  type LoadMrpInputResult,
  type RawMaterial,
  MAX_DEPTH,
  buildWarehouseMap,
  findInventoryMatches,
  computeInFlight,
  resolveStock,
  loadOpenPoItems,
  resolveItemAttributes,
} from './mrpDataLoader.parts';

export type { MrpInputFlags, LoadMrpInputParams, LoadMrpInputResult };

export async function loadMrpInput(
  db: Firestore,
  company_code: string,
  params: LoadMrpInputParams
): Promise<LoadMrpInputResult> {
  const flags: MrpInputFlags = {
    cycleProductCodes: [],
    unmatchedItems: [],
    openPoTruncated: false,
    unresolvedVendorItems: [],
    leadTimeAssumedItems: [],
  };
  let readCount = 0;

  const targetProductId = (params.productKey || '').trim();
  if (!targetProductId) return { root: null, flags, readCount };

  const companyRef = db.collection('Companies').doc(company_code);

  // 1. 완제품 BOM 찾기 (doc id -> product_id -> product_code)
  const bomSnap = await companyRef.collection('BOM').doc(targetProductId).get();
  readCount += 1;
  let bomData = bomSnap.exists ? (bomSnap.data() as Record<string, unknown>) : null;

  if (!bomData) {
    const qSnap = await companyRef.collection('BOM').where('product_id', '==', targetProductId).limit(1).get();
    readCount += qSnap.empty ? 0 : qSnap.docs.length;
    if (!qSnap.empty) {
      bomData = qSnap.docs[0].data() as Record<string, unknown>;
    } else {
      const cSnap = await companyRef.collection('BOM').where('product_code', '==', targetProductId).limit(1).get();
      readCount += cSnap.empty ? 0 : cSnap.docs.length;
      if (!cSnap.empty) bomData = cSnap.docs[0].data() as Record<string, unknown>;
    }
  }
  if (!bomData) return { root: null, flags, readCount };

  // 3. 실재고: listCompanyItems 1회 호출
  // ponytail: 회사 품목 전체 1회 읽기 — 수천 건 회사면 필요 sku 한정 쿼리로
  const companyItems = await listCompanyItems(db, company_code);
  readCount += companyItems.length;
  const warehouseMap = buildWarehouseMap(companyItems);

  // 4. 열린 발주(입고 예정)
  const { openPoItems, poReadCount } = await loadOpenPoItems(companyRef, flags);
  readCount += poReadCount;

  // 5 & 8. 거래처 캐시
  const clientCache = new Map<string, { name?: string } | null>();
  async function getClient(vId: string) {
    if (clientCache.has(vId)) return clientCache.get(vId)!;
    const snap = await companyRef.collection('Clients').doc(vId).get();
    readCount += 1;
    const data = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    const res = data ? { name: (data.name as string) || (data.client_name as string) || undefined } : null;
    clientCache.set(vId, res);
    return res;
  }

  // 2. 재귀 BOM 노드 빌더
  async function buildNode(m: RawMaterial, depth: number, ancestors: Set<string>): Promise<BOMNode> {
    const itemKey = m.sku_code || m.name;
    const matches = findInventoryMatches(warehouseMap, m.sku_code, m.name);
    const primary = matches[0];

    const currentStock = resolveStock(matches, itemKey, flags);
    const { unitPrice, safetyStock, leadTimeDays, moq, vendorId } = resolveItemAttributes(
      matches,
      m,
      itemKey,
      flags
    );

    let preferredVendorId: string | undefined;
    let preferredVendorName: string | undefined;
    if (vendorId) {
      const cl = await getClient(vendorId);
      if (cl) {
        preferredVendorId = vendorId;
        preferredVendorName = cl.name;
      }
    }
    if (!preferredVendorId && !flags.unresolvedVendorItems.includes(itemKey)) {
      flags.unresolvedVendorItems.push(itemKey);
    }

    let children: BOMNode[] | undefined;
    if (m.sku_code) {
      if (ancestors.has(m.sku_code)) {
        if (!flags.cycleProductCodes.includes(m.sku_code)) flags.cycleProductCodes.push(m.sku_code);
      } else if (depth < MAX_DEPTH) {
        const subSnap = await companyRef.collection('BOM').where('product_code', '==', m.sku_code).limit(1).get();
        readCount += subSnap.empty ? 0 : subSnap.docs.length;
        if (!subSnap.empty) {
          const subData = subSnap.docs[0].data() as Record<string, unknown>;
          const subMats = (Array.isArray(subData.materials) ? subData.materials : []) as RawMaterial[];
          if (subMats.length > 0) {
            const nextAncestors = new Set(ancestors);
            nextAncestors.add(m.sku_code);
            children = [];
            for (const sm of subMats) {
              children.push(await buildNode(sm, depth + 1, nextAncestors));
            }
          }
        }
      }
    }

    return {
      itemId: m.sku_code || (primary?.id as string) || m.name,
      itemName: (primary?.item_name as string) || (primary?.name as string) || m.name,
      qtyPerParent: Number(m.qty) || 1,
      unitPrice,
      currentStock,
      safetyStock,
      inFlightQty: computeInFlight(openPoItems, m.sku_code, m.name),
      leadTimeDays,
      moq,
      ...(preferredVendorId ? { preferredVendorId } : {}),
      ...(preferredVendorName ? { preferredVendorName } : {}),
      ...(children && children.length > 0 ? { children } : {}),
    };
  }

  const rootProductCode = String(bomData.product_code || bomData.product_id || targetProductId).trim();
  const rootProductName = String(bomData.product_name || '완제품').trim();
  const rootAncestors = new Set<string>([rootProductCode]);

  const rawMats = (Array.isArray(bomData.materials) ? bomData.materials : []) as RawMaterial[];
  const rootChildren: BOMNode[] = [];
  for (const rm of rawMats) {
    rootChildren.push(await buildNode(rm, 2, rootAncestors));
  }

  const rootMatches = findInventoryMatches(warehouseMap, bomData.product_code as string, bomData.product_name as string);
  const rootStock = rootMatches.length > 0
    ? rootMatches.reduce((sum, it) => sum + availableOf(it), 0)
    : Number(bomData.current_stock || 0);

  const root: BOMNode = {
    itemId: rootProductCode,
    itemName: rootProductName,
    qtyPerParent: 1,
    unitPrice: Number(bomData.price || 0),
    currentStock: rootStock,
    ...(rootChildren.length > 0 ? { children: rootChildren } : {}),
  };

  return { root, flags, readCount };
}
