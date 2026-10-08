import { FieldValue } from 'firebase-admin/firestore';
import { RankWeight, type RankType } from '@/constants/rankWeight';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { assertAvailable } from '@/lib/inventory/availableQty';
import { resolveEntryStatus } from '@/lib/finance/postingMode';
import { buildSaleLedger, buildSalesJournal } from '@/services/sales/clientLedger';
import { getShipmentStatus } from './shipmentStatus';
import { createStockTxBuffer, applyStockChangeInTx, type StockTxBuffer } from '@/lib/inventory/applyStockChange';

export const err = (msg: string, status: number, code?: string) => Object.assign(new Error(msg), { status, code });

export function validateOrderBranchPermission(salesData: any, userBranch: string, userRole: string, callerRank: RankType | string) {
  const targetBranch = salesData.branch_id || '';
  const isCallerHQ = isHqBranch(userBranch), isMasterOrAdmin = userRole === 'master' || userRole === 'admin';
  if (!targetBranch && !isMasterOrAdmin && !isCallerHQ) throw err('본사 수주에 대한 출고 권한이 없습니다.', 403);
  if (targetBranch) {
    const isHQDir = isMasterOrAdmin || callerRank === '대표' || (isCallerHQ && (callerRank === '이사' || (RankWeight[callerRank as RankType] ?? 0) >= 90));
    if (!sameBranch(userBranch, targetBranch) && !isHQDir) throw err('타 지점 수주에 대한 출고 권한이 없습니다.', 403);
  }
}

export function parseAndValidateOrderItems(salesData: any, itemsSubSnap: any) {
  const hasSubcollection = !itemsSubSnap.empty;
  const currentOrderItems = hasSubcollection
    ? itemsSubSnap.docs.map((d: any) => ({ docId: d.id, ref: d.ref, ...d.data() }))
    : (Array.isArray(salesData.items) ? salesData.items.map((it: any, idx: number) => ({ docId: it.item_id || `item_${idx}`, ...it })) : []);
  if (currentOrderItems.length === 0) throw err('수주 건에 품목이 존재하지 않습니다.', 400);
  const itemKeys = currentOrderItems.map((it: any) => it.item_id || it.docId);
  if (new Set(itemKeys).size !== itemKeys.length) throw err('수주 품목 목록에 중복된 품목이 존재합니다.', 400);
  for (const oi of currentOrderItems) {
    const rawQty = oi.quantity !== undefined ? oi.quantity : oi.qty;
    if (rawQty === undefined || rawQty === null || rawQty === '' || isNaN(Number(rawQty)) || Number(rawQty) <= 0) {
      throw err('수주 품목의 원래 수량 정보가 없거나 유효하지 않습니다.', 400);
    }
  }
  return { hasSubcollection, currentOrderItems };
}

export function resolveRequestedItems(currentOrderItems: any[], lines?: any[]) {
  const requestedItems: any[] = [];
  const matchedIdxSet = new Set<number>();
  if (Array.isArray(lines) && lines.length > 0) {
    for (const line of lines) {
      const lk = String(line.item_key ?? '').trim();
      const matchedIdx = currentOrderItems.findIndex((oi: any, idx: number) =>
        lk === String(oi.docId) || (oi.item_id && lk === String(oi.item_id)) || String(idx) === lk
      );
      if (matchedIdx === -1) throw err(`수주 품목을 찾을 수 없습니다: ${lk}`, 400);
      if (matchedIdxSet.has(matchedIdx)) throw err('같은 품목이 중복으로 요청되었습니다.', 400);
      matchedIdxSet.add(matchedIdx);
      const shipQty = Number(line.qty);
      if (!Number.isInteger(shipQty) || shipQty < 1) throw err('출하 수량은 1 이상의 정수여야 합니다.', 400);
      const oi = currentOrderItems[matchedIdx], rem = (Number(oi.quantity ?? oi.qty) || 0) - (Number(oi.shipped_qty) || 0);
      if (shipQty > rem) throw err(`출하 수량(${shipQty}개)이 품목(${oi.item_name || oi.docId})의 잔여 수량(${rem}개)을 초과할 수 없습니다.`, 400);
      requestedItems.push({
        item_id: oi.item_id || oi.docId, item_name: oi.item_name || oi.docId,
        spec: oi.spec || '', qty: shipQty, unit_price: Number(oi.price ?? oi.unit_price ?? 0), matchedIdx,
      });
    }
  } else {
    for (let idx = 0; idx < currentOrderItems.length; idx++) {
      const oi = currentOrderItems[idx], rem = (Number(oi.quantity ?? oi.qty) || 0) - (Number(oi.shipped_qty) || 0);
      if (rem > 0) requestedItems.push({ item_id: oi.item_id || oi.docId, item_name: oi.item_name || oi.docId, spec: oi.spec || '', qty: rem, unit_price: Number(oi.price ?? oi.unit_price ?? 0), matchedIdx: idx });
    }
  }
  if (requestedItems.length === 0) throw err('출하 가능한 잔여 품목이 없습니다.', 400);
  return requestedItems;
}

export function calculateShipmentOrderItems(currentOrderItems: any[], requestedItems: any[]) {
  let calculatedShipmentAmount = 0, calculatedSupplyAmount = 0, calculatedVatAmount = 0;
  const updatedOrderItems = currentOrderItems.map((oi: any, idx: number) => {
    const total = Number(oi.quantity ?? oi.qty) || 0, prev = Number(oi.shipped_qty) || 0;
    const req = requestedItems.find((r: any) => r.matchedIdx === idx), shipQty = req ? req.qty : 0, newShipped = prev + shipQty;
    if (shipQty > 0) {
      const lSupply = shipQty * (Number(oi.price ?? oi.unit_price) || 0);
      calculatedShipmentAmount += lSupply; calculatedSupplyAmount += lSupply; calculatedVatAmount += Math.floor(lSupply * 0.1);
    }
    return { ...oi, shipped_qty: newShipped, remaining_qty: total - newShipped, ...(oi.quantity !== undefined ? { quantity: oi.quantity } : {}), ...(oi.qty !== undefined ? { qty: oi.qty } : {}) };
  });
  return { updatedOrderItems, calculatedShipmentAmount, calculatedSupplyAmount, calculatedVatAmount };
}

export async function processWarehouseItems(transaction: any, whItemsRef: any, warehouseId: string, requestedItems: any[]) {
  const whUpdates: { ref: any; currentQty: number; shipQty: number; itemId: string; itemName: string; safety?: number; prevAvg?: unknown }[] = [];
  for (const it of requestedItems) {
    const shipQty = Number(it.qty) || 0;
    if (shipQty <= 0) continue;
    let whDocSnap: any = null;
    if (it.item_id) {
      const snap = await transaction.get(whItemsRef.doc(it.item_id));
      if (snap.exists) whDocSnap = snap;
      else { const qSnap = await transaction.get(whItemsRef.where('sku_code', '==', it.item_id).limit(1)); if (!qSnap.empty) whDocSnap = qSnap.docs[0]; }
    }
    if (!whDocSnap && it.item_name) {
      const nameSnap = await transaction.get(whItemsRef.where('item_name', '==', it.item_name).limit(1));
      if (!nameSnap.empty) whDocSnap = nameSnap.docs[0];
    }
    if (!whDocSnap) throw err(`[출하 재고 부족] ${it.item_name || it.item_id}의 창고 재고가 존재하지 않습니다.`, 409);
    const whData = typeof whDocSnap.data === 'function' ? whDocSnap.data() : whDocSnap.data;
    assertAvailable(whData, shipQty, it.item_name || it.item_id);
    const currentWhQty = Number(whData?.quantity || 0);
    it.inventory_item_id = whDocSnap.id; it.inventory_list_id = warehouseId;
    whUpdates.push({ ref: whDocSnap.ref, currentQty: currentWhQty, shipQty, itemId: whDocSnap.id, itemName: it.item_name || whData?.item_name || it.item_id,
      safety: whData?.safety_stock == null ? undefined : Number(whData.safety_stock), prevAvg: whData?.moving_average_cost });
  }
  return whUpdates;
}

export function applyWarehouseUpdates(
  transaction: any, db: any, company_code: string, warehouseId: string,
  whUpdates: any[], uid: string, userName: string, orderNumberOrId: string,
  branchUid?: string,
  txBuffer?: StockTxBuffer
) {
  const buffer = txBuffer || createStockTxBuffer();
  for (const upd of whUpdates) {
    const buffered = buffer.get(upd.ref.path);
    const effectivePrev = buffered !== undefined ? buffered.qty : upd.currentQty;
    const newQty = effectivePrev - upd.shipQty;
    applyStockChangeInTx(transaction, buffer, {
      itemRef: upd.ref,
      item: { moving_average_cost: upd.prevAvg, safety_stock: upd.safety, item_name: upd.itemName },
      prevQty: effectivePrev,
      nextQty: newQty,
      itemExtra: { updated_at: FieldValue.serverTimestamp() },
      itRef: db.collection('Companies').doc(company_code).collection('Inventory_Transactions').doc(),
      itDoc: {
        company_code, item_id: upd.itemId, item_name: upd.itemName, list_id: warehouseId, type: 'OUT',
        quantity: upd.shipQty, previous_quantity: effectivePrev, new_quantity: newQty, created_at: FieldValue.serverTimestamp(),
        created_by: uid, user_name: userName || '담당자', memo: `수주 출하 (${orderNumberOrId})`,
        ...(branchUid ? { branch_uid: branchUid } : {}),
      },
    });
  }
}

export async function checkExistingShipment(
  transaction: any, existingShipmentRef: any, company_code: string, shipmentNo: string
): Promise<{ existingData: any; idempotentResult?: { shipmentId: string; shipmentNo: string; idempotent: boolean } }> {
  if (!existingShipmentRef) return { existingData: null };
  const expectedPrefix = `Companies/${company_code}/Shipments`;
  if (!existingShipmentRef.path || !existingShipmentRef.path.startsWith(expectedPrefix)) throw err('출하 문서를 찾을 수 없습니다.', 404);
  const snap = await transaction.get(existingShipmentRef);
  if (!snap.exists) throw err('출하 문서를 찾을 수 없습니다.', 404);
  const existingData = snap.data() || {};
  const curStatus = getShipmentStatus(existingData);
  if (['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'].includes(curStatus)) {
    return { existingData, idempotentResult: { shipmentId: existingShipmentRef.id, shipmentNo: existingData.shipment_no || shipmentNo, idempotent: true } };
  }
  if (curStatus === 'CANCELED' || curStatus === 'CANCELLED') throw err('취소된 출하 지시는 확정할 수 없습니다.', 409);
  if (curStatus !== 'READY') throw err(`출하 확정할 수 없는 상태입니다: ${curStatus}`, 409);
  return { existingData };
}

export function recordShipmentAccounting(
  transaction: any, db: any, company_code: string, shipmentId: string, salesOrderId: string,
  salesData: any, resolvedClientName: string, calculatedSupplyAmount: number, calculatedVatAmount: number,
  finalBranchId: string, uid: string, financeOn: boolean, postingMode: any,
  branchUid?: string
) {
  const sl = buildSaleLedger({
    shipmentId, salesOrderId, clientId: salesData.client_id ?? null, clientName: resolvedClientName,
    supply: calculatedSupplyAmount, vat: calculatedVatAmount, branchId: finalBranchId, uid, occurredAt: new Date().toISOString(),
  });
  if (sl) {
    transaction.set(
      db.collection('Companies').doc(company_code).collection('clientReceivables').doc(sl.id),
      { ...sl.data, ...(branchUid ? { branch_uid: branchUid } : {}) }
    );
  }
  if (financeOn) {
    const sj = buildSalesJournal({
      shipmentId, supply: calculatedSupplyAmount, vat: calculatedVatAmount, status: resolveEntryStatus(postingMode, 'AUTO'), uid, clientId: salesData.client_id ?? null,
    });
    if (sj) {
      transaction.set(
        db.collection('Companies').doc(company_code).collection('JournalEntries').doc(),
        { ...sj, ...(branchUid ? { branch_uid: branchUid } : {}) }
      );
    }
  }
}
