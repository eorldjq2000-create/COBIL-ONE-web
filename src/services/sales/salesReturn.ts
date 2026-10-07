import { db } from '@/lib/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { buildReturnLedger, buildSalesReturnJournal } from './clientLedger';
import { calculateReturnAmounts, checkBranchAccess, createSalesReturnError } from './returnAmounts';
import { computeRequestHash, validateReturnDate, logSalesReturnAudit, type ProcessSalesReturnParams } from './returnDate';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { stockChangeFor } from '@/lib/inventory/stockChangeFor';

export { computeRequestHash, createSalesReturnError };
export type { ProcessSalesReturnParams };

export async function processSalesReturn(params: ProcessSalesReturnParams) {
  const { company_code, uid, userName, userRole, userBranch, userRank = '사원', idempotencyKey, requestHash, payload } = params;
  const returnId = `SR_${idempotencyKey}`;
  const returnRef = db.collection('Companies').doc(company_code).collection('SalesReturns').doc(returnId);
  const shipmentRef = db.collection('Companies').doc(company_code).collection('Shipments').doc(payload.shipmentId);

  const txResult = await db.runTransaction(async (tx: any) => {
    const existingSnap = await tx.get(returnRef);
    if (existingSnap.exists) {
      const ex = existingSnap.data();
      if (ex.request_hash && ex.request_hash !== requestHash) throw createSalesReturnError('IDEMPOTENCY_KEY_REUSED', 409, 'IDEMPOTENCY_KEY_REUSED');
      checkBranchAccess(userBranch, userRank, userRole, ex.branch_id || '');
      return {
        idempotent: true, returnId: ex.return_id || returnId, returnNo: ex.return_no, returned_at: ex.returned_at || '',
        supply_amount: ex.supply_amount, vat: ex.vat, total_amount: ex.total_amount, restocked: ex.restock,
        journalCreated: Boolean(ex.journal_entry_id), salesOrderStatus: ex.sales_order_status || 'PARTIALLY_SHIPPED',
        remainingQtyByItem: ex.remaining_qty_by_item || {},
      };
    }
    const shipSnap = await tx.get(shipmentRef);
    if (!shipSnap.exists) throw createSalesReturnError('출하 문서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
    const ship = shipSnap.data();
    const shipStatus = getShipmentStatus(ship);
    if (!ship.sales_order_id || !['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'].includes(shipStatus)) {
      throw createSalesReturnError('반품 가능한 출하 건이 아닙니다.', 409, 'NOT_RETURNABLE');
    }
    if (ship.return_status === 'FULL') throw createSalesReturnError('이미 전량 반품된 출하 건입니다.', 409, 'ALREADY_FULLY_RETURNED');
    const returnedAt = validateReturnDate(payload.returned_at, ship.shipped_at || ship.created_at);
    const soRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc(ship.sales_order_id);
    const soSnap = await tx.get(soRef);
    if (!soSnap.exists) throw createSalesReturnError('해당 수주 건을 찾을 수 없습니다.', 409, 'NOT_RETURNABLE');
    const so = soSnap.data();
    if (ship.branch_id && so.branch_id && ship.branch_id !== so.branch_id) {
      throw createSalesReturnError('출하와 수주의 지점이 일치하지 않습니다.', 409, 'BRANCH_MISMATCH');
    }
    const finalBranchId = so.branch_id || ship.branch_id || '';
    checkBranchAccess(userBranch, userRank, userRole, finalBranchId);
    const ledgerBranchId = ship.branch_id || finalBranchId || '';
    const itemsSubSnap = await tx.get(soRef.collection('Items'));
    const orderItems = !itemsSubSnap.empty ? itemsSubSnap.docs.map((d: any) => ({ docId: d.id, ref: d.ref, ...d.data() })) :
      (Array.isArray(so.items) ? so.items.map((it: any, idx: number) => ({ docId: it.item_id || `item_${idx}`, ...it })) : []);
    const ledgerRef = db.collection('Companies').doc(company_code).collection('clientReceivables').doc(`SALE_${payload.shipmentId}`);
    const ledgerSnap = await tx.get(ledgerRef);
    const shipAmount = Number(ship.total_amount ?? (Number(ship.supply_amount || 0) + Number(ship.vat || 0)));
    if (!ledgerSnap.exists && shipAmount > 0) throw createSalesReturnError('원장 기록이 없어 반품할 수 없습니다.', 409, 'NOT_RETURNABLE');
    const originalLedger = ledgerSnap.exists ? {
      supply_amount: Number(ledgerSnap.data().supply_amount ?? 0), vat: Number(ledgerSnap.data().vat ?? 0),
    } : { supply_amount: 0, vat: 0 };
    const jEntriesCol = db.collection('Companies').doc(company_code).collection('JournalEntries');
    const jSnap = await tx.get(jEntriesCol.where('source', '==', 'SALES').where('source_doc_id', '==', payload.shipmentId).limit(1));
    const hasOrigJ = !jSnap.empty;
    const origJStatus = hasOrigJ ? jSnap.docs[0].data().status : null;
    const st = origJStatus ?? 'POSTED';
    const isVoidOrRejected = ['REJECTED', 'VOID', 'CANCELLED', 'CANCELED'].includes(st);
    const isDraftOrPending = ['DRAFT', 'PENDING'].includes(st);
    if (hasOrigJ && !isVoidOrRejected && !isDraftOrPending) await assertMonthOpen(db, company_code, returnedAt, tx);

    const invTransactions: Array<{ itemId: string; itemName: string; listId: string; addQty: number; path: string }> = [];
    const whDocUpdates = new Map<string, { ref: any; currentQty: number; totalAddQty: number; item?: Record<string, unknown>; chg?: ReturnType<typeof stockChangeFor> }>();
    if (payload.restock) {
      for (const reqIt of payload.items) {
        const sIt = (ship.items || []).find((it: any) => String(it.item_id) === String(reqIt.item_id));
        if (!sIt?.inventory_item_id) throw createSalesReturnError('RESTOCK_TARGET_MISSING', 409, 'RESTOCK_TARGET_MISSING');
        const listId = sIt.inventory_list_id || ship.warehouse_id;
        const whItemRef = db.collection('Companies').doc(company_code).collection('Lists').doc(listId).collection('Items').doc(sIt.inventory_item_id);
        const path = whItemRef.path;
        let entry = whDocUpdates.get(path);
        if (!entry) {
          const whSnap = await tx.get(whItemRef);
          if (!whSnap.exists) throw createSalesReturnError('RESTOCK_TARGET_MISSING', 409, 'RESTOCK_TARGET_MISSING');
          entry = { ref: whItemRef, currentQty: Number(whSnap.data()?.quantity || 0), totalAddQty: 0, item: whSnap.data() };
          whDocUpdates.set(path, entry);
        }
        entry.totalAddQty += reqIt.qty;
        invTransactions.push({ itemId: sIt.inventory_item_id, itemName: sIt.item_name || sIt.item_id, listId, addQty: reqIt.qty, path });
      }
    }
    const allShipItems = (ship.items || []).map((it: any) => ({
      item_id: String(it.item_id), qty: Number(it.qty || 0), returned_qty: Number(it.returned_qty || 0),
    }));
    const returnItemInputs = payload.items.map((reqIt) => {
      const sIt = (ship.items || []).find((it: any) => String(it.item_id) === String(reqIt.item_id));
      if (!sIt) throw createSalesReturnError('ITEM_NOT_IN_SHIPMENT', 400, 'ITEM_NOT_IN_SHIPMENT');
      const avail = Number(sIt.qty || 0) - Number(sIt.returned_qty || 0);
      if (reqIt.qty > avail) throw createSalesReturnError('RETURN_QTY_EXCEEDED', 400, 'RETURN_QTY_EXCEEDED');
      return {
        item_id: String(sIt.item_id), item_name: sIt.item_name, unit_price: Number(sIt.unit_price || 0),
        total_qty: Number(sIt.qty || 0), prev_returned_qty: Number(sIt.returned_qty || 0), return_qty: reqIt.qty,
      };
    });
    for (const reqIt of payload.items) {
      const matchCount = orderItems.filter((oi: any) => String(reqIt.item_id) === String(oi.item_id || oi.docId)).length;
      if (matchCount !== 1) throw createSalesReturnError('반품 품목과 일치하는 수주 품목이 정확히 1개가 아닙니다.', 409, 'ORDER_ITEM_MISMATCH');
    }
    const newOrderItems = orderItems.map((oi: any) => {
      const req = payload.items.find((r) => String(r.item_id) === String(oi.item_id || oi.docId));
      if (!req) return oi;
      const shipped = Number(oi.shipped_qty || 0), total = Number(oi.quantity ?? oi.qty ?? 0);
      if (shipped < req.qty) throw createSalesReturnError('수주 출하량 하한 위반', 409, 'ORDER_SHIPPED_QTY_UNDERFLOW');
      const newShipped = shipped - req.qty;
      if (newShipped < 0 || newShipped > total) throw createSalesReturnError('수주 출하량 범위 위반', 409, 'INVALID_SHIPPED_QTY');
      return { ...oi, shipped_qty: newShipped, remaining_qty: total - newShipped };
    });
    const amounts = calculateReturnAmounts({
      originalLedger, prevReturnedSupply: Number(ship.returned_supply_amount || 0),
      prevReturnedVat: Number(ship.returned_vat || 0), returnItems: returnItemInputs, allShipmentItems: allShipItems,
    });
    const returnNo = await generateDocNumber({ company_code, prefix: 'SR', transaction: tx });
    for (const w of whDocUpdates.values()) { w.chg = stockChangeFor(w.item, w.currentQty, w.currentQty + w.totalAddQty, { qty: w.totalAddQty, unitCost: null }); tx.update(w.ref, { quantity: w.currentQty + w.totalAddQty, ...w.chg.itemPatch, updated_at: FieldValue.serverTimestamp() }); }
    for (const t of invTransactions) {
      tx.set(db.collection('Companies').doc(company_code).collection('Inventory_Transactions').doc(), {
        company_code, item_id: t.itemId, item_name: t.itemName, list_id: t.listId, type: 'IN', reason_code: 'RETURN', ...whDocUpdates.get(t.path)?.chg?.txPatch,
        sub_type: '판매반품', quantity: t.addQty, created_at: FieldValue.serverTimestamp(), created_by: uid,
        user_name: userName || '담당자', memo: `판매 반품 (${returnNo})`,
      });
    }
    if (!itemsSubSnap.empty) {
      for (const oi of newOrderItems) {
        if (oi.ref) tx.update(oi.ref, { shipped_qty: oi.shipped_qty, remaining_qty: oi.remaining_qty, updated_at: FieldValue.serverTimestamp() });
      }
    }
    const isAllZero = newOrderItems.every((oi: any) => (oi.shipped_qty || 0) === 0);
    const newSoStatus = isAllZero ? 'WAITING_SHIPMENT' : 'PARTIALLY_SHIPPED';
    tx.update(soRef, { items: newOrderItems.map(({ ref, docId, ...rest }: any) => rest), status: newSoStatus, updated_at: new Date() });
    const updatedShipItems = (ship.items || []).map((it: any) => {
      const r = payload.items.find((x) => String(x.item_id) === String(it.item_id));
      return { ...it, returned_qty: Number(it.returned_qty || 0) + (r ? r.qty : 0) };
    });
    const isFull = updatedShipItems.every((it: any) => Number(it.returned_qty || 0) >= Number(it.qty || 0));
    tx.update(shipmentRef, {
      items: updatedShipItems, returned_supply_amount: Number(ship.returned_supply_amount || 0) + amounts.supply_amount,
      returned_vat: Number(ship.returned_vat || 0) + amounts.vat, return_status: isFull ? 'FULL' : 'PARTIAL', updated_at: new Date(),
    });
    let returnLedgerId: string | null = null;
    const rLedger = buildReturnLedger({
      returnId, shipmentId: payload.shipmentId, salesOrderId: ship.sales_order_id,
      clientId: ship.client_id ?? so.client_id ?? null, clientName: ship.client_name || so.client_name || '기타',
      supply: amounts.supply_amount, vat: amounts.vat, branchId: ledgerBranchId, uid, occurredAt: returnedAt,
    });
    if (rLedger) {
      returnLedgerId = rLedger.id;
      tx.set(db.collection('Companies').doc(company_code).collection('clientReceivables').doc(rLedger.id), rLedger.data);
    }
    let jId: string | null = null;
    if (hasOrigJ && !isVoidOrRejected && amounts.total_amount > 0) {
      const retJ = buildSalesReturnJournal({
        returnId, shipmentId: payload.shipmentId, supply: amounts.supply_amount, vat: amounts.vat,
        status: isDraftOrPending ? 'DRAFT' : 'POSTED', uid, clientId: ship.client_id ?? so.client_id ?? null,
      });
      if (retJ) {
        retJ.date = returnedAt;
        const jRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
        jId = jRef.id;
        tx.set(jRef, retJ);
      }
    }
    const remainingQtyByItem: Record<string, number> = {};
    for (const oi of newOrderItems) remainingQtyByItem[String(oi.item_id || oi.docId)] = oi.remaining_qty;

    tx.set(returnRef, {
      return_id: returnId, return_no: returnNo, shipment_id: payload.shipmentId, shipment_no: ship.shipment_no || '',
      sales_order_id: ship.sales_order_id, sales_order_no: so.order_number || '', client_id: ship.client_id ?? so.client_id ?? null,
      client_name: ship.client_name || so.client_name || '', branch_id: ledgerBranchId, warehouse_id: ship.warehouse_id || '',
      items: amounts.items, supply_amount: amounts.supply_amount, vat: amounts.vat, total_amount: amounts.total_amount,
      reason_code: payload.reason_code, memo: payload.memo || '', restock: payload.restock, status: 'COMPLETED',
      returned_at: returnedAt, request_hash: requestHash, ledger_id: returnLedgerId, journal_entry_id: jId,
      sales_order_status: newSoStatus, remainingQtyByItem, created_by: uid, created_at: FieldValue.serverTimestamp(),
    });
    tx.set(db.collection('Companies').doc(company_code).collection('AuditOutbox').doc(returnId), {
      return_id: returnId, company_code, operator_uid: uid, action_type: 'CREATE', target_module: 'SALES_RETURN',
      payload: { returnNo, shipmentId: payload.shipmentId, totalAmount: amounts.total_amount }, created_at: FieldValue.serverTimestamp(),
    });
    return {
      returnId, returnNo, returned_at: returnedAt, supply_amount: amounts.supply_amount, vat: amounts.vat,
      total_amount: amounts.total_amount, restocked: payload.restock, journalCreated: Boolean(jId),
      salesOrderStatus: newSoStatus, remainingQtyByItem,
    };
  });

  if (!txResult.idempotent) {
    await logSalesReturnAudit(company_code, uid, returnId, txResult.returnNo, payload.shipmentId, txResult.total_amount);
  }
  return txResult;
}
