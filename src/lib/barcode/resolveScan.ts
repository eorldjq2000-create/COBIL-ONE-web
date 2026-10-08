import type { Firestore } from 'firebase-admin/firestore';
import { normalizeScan, parseGs1, isValidGtin, skuCandidates } from './gs1';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope, type BranchUser } from '@/lib/branch/branchScope';

export type ScanResolveStatus = 'FOUND' | 'AMBIGUOUS' | 'NOT_FOUND' | 'INVALID';

export interface ScanResolveItem {
  id: string;
  listId: string;
  listName: string;
  item_name: string;
  sku_code: string;
  quantity: number;
  unit?: string;
}

export interface ScanResolveParsed {
  gtin?: string;
  lot?: string;
  serial?: string;
}

export interface ScanResolveResult {
  status: ScanResolveStatus;
  items: ScanResolveItem[];
  parsed: ScanResolveParsed;
  gtinValid?: boolean;
}

export interface ResolveScanOptions {
  code: string;
  listId?: string;
}

export class WarehouseNotFoundError extends Error {
  constructor(message = 'NOT_FOUND') {
    super(message);
    this.name = 'WarehouseNotFoundError';
  }
}

interface WarehouseDoc {
  id: string;
  list_name?: string;
  name?: string;
  branch_uid?: unknown;
  is_deleted?: unknown;
  [key: string]: unknown;
}

export async function resolveScan(
  db: Firestore | FirebaseFirestore.Firestore,
  company_code: string,
  user: BranchUser,
  options: ResolveScanOptions
): Promise<ScanResolveResult> {
  const rawCode = options?.code;
  if (typeof rawCode !== 'string' || rawCode.length > 64) {
    return { status: 'INVALID', items: [], parsed: {} };
  }

  const normalized = normalizeScan(rawCode);
  if (normalized.kind === 'EMPTY' || !normalized.code || normalized.code.length > 64) {
    return { status: 'INVALID', items: [], parsed: {} };
  }

  const parsedGs1 = parseGs1(normalized.code);
  const parsed: ScanResolveParsed = {};
  if (parsedGs1.gtin) parsed.gtin = parsedGs1.gtin;
  if (parsedGs1.lot) parsed.lot = parsedGs1.lot;
  if (parsedGs1.serial) parsed.serial = parsedGs1.serial;

  let gtinValid: boolean | undefined = undefined;
  if (parsed.gtin) {
    gtinValid = isValidGtin(parsed.gtin);
  } else if (/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(normalized.code)) {
    gtinValid = isValidGtin(normalized.code);
    parsed.gtin = normalized.code;
  }

  const candidates = skuCandidates(parsedGs1.unparsed ? normalized.code : parsedGs1);
  if (candidates.length === 0) {
    candidates.push(normalized.code);
  }

  const switchOn = await readBranchSwitch(db, company_code);
  const scope = branchScope(user, switchOn);

  let targetWarehouses: WarehouseDoc[] = [];

  const toWhDoc = (id: string, data: any): WarehouseDoc => ({
    id,
    list_name: data?.list_name,
    name: data?.name,
    branch_uid: data?.branch_uid,
    is_deleted: data?.is_deleted,
    ...data,
  });

  if (options.listId) {
    const whSnap = await db.collection('Companies').doc(company_code).collection('Inventory_Lists').doc(options.listId).get();
    if (!whSnap?.exists) throw new WarehouseNotFoundError();
    const whData = whSnap.data() || {};
    if (whData.is_deleted === true) throw new WarehouseNotFoundError();
    const filtered = filterByScope<WarehouseDoc>([toWhDoc(whSnap.id, whData)], scope);
    if (filtered.length === 0) throw new WarehouseNotFoundError();
    targetWarehouses = filtered;
  } else {
    const listsSnap = await db.collection('Companies').doc(company_code).collection('Inventory_Lists').limit(100).get();
    const active = (listsSnap?.docs || [])
      .filter((d) => d.data()?.is_deleted !== true)
      .map((d) => toWhDoc(d.id, d.data() || {}));
    targetWarehouses = filterByScope<WarehouseDoc>(active, scope);
  }

  if (targetWarehouses.length === 0) {
    return {
      status: 'NOT_FOUND',
      items: [],
      parsed,
      ...(typeof gtinValid === 'boolean' ? { gtinValid } : {}),
    };
  }

  const queryPromises = targetWarehouses.map(async (wh) => {
    const listName = (wh.list_name || wh.name || wh.id) as string;
    const itemsCol = db
      .collection('Companies')
      .doc(company_code)
      .collection('Lists')
      .doc(wh.id)
      .collection('Items');

    const snap = await itemsCol.where('sku_code', 'in', candidates).limit(5).get();
    const matched: ScanResolveItem[] = [];

    for (const doc of snap?.docs || []) {
      const data = doc.data() || {};
      if (data.is_deleted === true) continue;
      matched.push({
        id: doc.id,
        listId: wh.id,
        listName,
        item_name: String(data.item_name || data.name || ''),
        sku_code: String(data.sku_code || ''),
        quantity: Number(data.quantity || 0),
        ...(data.unit !== undefined && data.unit !== null ? { unit: String(data.unit) } : {}),
      });
    }
    return matched;
  });

  const queryResults = await Promise.all(queryPromises);
  const allItems = queryResults.flat();

  let status: ScanResolveStatus;
  if (allItems.length === 0) {
    status = 'NOT_FOUND';
  } else if (allItems.length === 1) {
    status = 'FOUND';
  } else {
    status = 'AMBIGUOUS';
  }

  return {
    status,
    items: allItems,
    parsed,
    ...(typeof gtinValid === 'boolean' ? { gtinValid } : {}),
  };
}
