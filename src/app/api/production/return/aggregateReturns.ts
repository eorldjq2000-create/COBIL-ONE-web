import { FieldValue } from 'firebase-admin/firestore';
import { matchInventoryItem } from '@/lib/production/matchInventoryItem';
import { stockChangeFor } from '@/lib/inventory/stockChangeFor';
import type { StockChangeTxPatch } from '@/lib/inventory/stockChange';
import type { RawMaterial, ReturnMaterialItem, ReturnInvDoc } from './route.parts';

export interface ReturnRow {
  name: string;
  qty: number;
}

export interface MatchedReturnItem {
  invDoc: ReturnInvDoc;
  totalQty: number;
  rows: ReturnRow[];
}

export interface UnmatchedReturnItem {
  name: string;
  totalQty: number;
  rows: ReturnRow[];
  matSku?: string;
}

export interface AggregatedReturnsResult {
  matched: MatchedReturnItem[];
  unmatched: UnmatchedReturnItem[];
}

export interface ExecuteReturnWritesParams {
  transaction: FirebaseFirestore.Transaction;
  companyRef: FirebaseFirestore.DocumentReference;
  itemsColRef: FirebaseFirestore.CollectionReference;
  aggregated: AggregatedReturnsResult;
  orderId: string;
  whId: string;
  whName: string;
  company_code: string;
  dateStr: string;
  uid: string;
  branchUid: string;
}

/** 요청된 반납 항목을 이름별로 합산한 뒤 기존 반납 누계와 더해 소요량 초과 여부를 검사 */
export function validateReturnLimits({
  items, rawMats, existingReturns,
}: {
  items: ReturnRow[]; rawMats: RawMaterial[]; existingReturns: ReturnMaterialItem[];
}): void {
  const sumByName = new Map<string, number>();
  for (const it of items) sumByName.set(it.name, (sumByName.get(it.name) || 0) + it.qty);

  for (const [name, requestedSum] of sumByName) {
    const reqMat = rawMats.find(rm => (rm.name || rm.raw_material_name || rm.item_name) === name);
    const reqQty = Number(reqMat?.required_qty ?? reqMat?.required_quantity ?? reqMat?.qty ?? 0);
    const prevReturned = existingReturns.filter(rm => rm.name === name).reduce((sum, rm) => sum + Number(rm.qty || 0), 0);
    if (prevReturned + requestedSum > reqQty) {
      throw new Error(`VALIDATION_ERROR: [${name}] 반납 합계(${prevReturned + requestedSum})가 소요량(${reqQty})을 초과합니다.`);
    }
  }
}

/** 반납 항목을 매칭 품목 ID(기존 품목) 또는 이름(신규 생성 대상)별로 집계하여 1회 쓰기를 준비 */
export function aggregateReturns({
  items, rawMats, inventoryDocs,
}: {
  items: ReturnRow[]; rawMats: RawMaterial[]; inventoryDocs: ReturnInvDoc[];
}): AggregatedReturnsResult {
  const matchedMap = new Map<string, MatchedReturnItem>();
  const unmatchedMap = new Map<string, UnmatchedReturnItem>();

  for (const item of items) {
    const reqMat = rawMats.find(rm => (rm.name || rm.raw_material_name || rm.item_name) === item.name);
    const matSku = reqMat?.sku_code || (reqMat?.raw_material_id && reqMat.raw_material_id !== item.name ? reqMat.raw_material_id : undefined);
    const invDoc = matchInventoryItem(inventoryDocs, { sku_code: matSku, name: item.name }, { allowNotFound: true });

    if (invDoc) {
      const existing = matchedMap.get(invDoc.id);
      if (!existing) {
        matchedMap.set(invDoc.id, { invDoc, totalQty: item.qty, rows: [{ name: item.name, qty: item.qty }] });
      } else {
        existing.totalQty += item.qty;
        existing.rows.push({ name: item.name, qty: item.qty });
      }
    } else {
      const existing = unmatchedMap.get(item.name);
      if (!existing) {
        unmatchedMap.set(item.name, { name: item.name, totalQty: item.qty, rows: [{ name: item.name, qty: item.qty }], matSku });
      } else {
        existing.totalQty += item.qty;
        existing.rows.push({ name: item.name, qty: item.qty });
      }
    }
  }

  return { matched: Array.from(matchedMap.values()), unmatched: Array.from(unmatchedMap.values()) };
}

/** 집계된 반납 항목을 바탕으로 창고 재고 증가(update/set) 및 Inventory_Transactions 쓰기를 실행 */
export function executeReturnWrites({
  transaction, companyRef, itemsColRef, aggregated, orderId, whId, whName, company_code, dateStr, uid, branchUid,
}: ExecuteReturnWritesParams): void {
  const recordTransactions = (itemId: string, rows: ReturnRow[], txPatch: StockChangeTxPatch) => {
    for (const row of rows) {
      const txRef = companyRef.collection('Inventory_Transactions').doc();
      transaction.set(txRef, {
        company_code,
        type: 'IN',
        sub_type: '자재반납',
        reason_code: 'RETURN',
        memo: '생산 자재 반납',
        order_id: orderId,
        item_id: itemId,
        item_name: row.name,
        warehouse_id: whId,
        warehouse_name: whName,
        quantity: row.qty,
        date: dateStr,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        ...txPatch,
        note: `생산 자재 반납 (${orderId})`,
        branch_uid: branchUid,
      });
    }
  };

  for (const m of aggregated.matched) {
    const prevQ = Number(m.invDoc.quantity) || 0;
    const chg = stockChangeFor(m.invDoc.raw, prevQ, prevQ + m.totalQty, { qty: m.totalQty, unitCost: null }, m.rows[0].name);
    transaction.update(m.invDoc.ref as FirebaseFirestore.DocumentReference, {
      quantity: prevQ + m.totalQty,
      ...chg.itemPatch,
      updated_at: FieldValue.serverTimestamp(),
    });
    recordTransactions(m.invDoc.id, m.rows, chg.txPatch);
  }

  for (const u of aggregated.unmatched) {
    const newDocRef = itemsColRef.doc();
    const itemId = newDocRef.id;
    const chg = stockChangeFor(null, 0, u.totalQty, { qty: u.totalQty, unitCost: null }, u.name);
    transaction.set(newDocRef, {
      item_name: u.name,
      quantity: u.totalQty,
      status: chg.itemPatch.status,
      warehouse_id: whId,
      warehouse_name: whName,
      company_code,
      ...(u.matSku ? { sku_code: u.matSku } : {}),
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
    recordTransactions(itemId, u.rows, chg.txPatch);
  }
}
