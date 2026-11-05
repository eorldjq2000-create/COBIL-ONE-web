import { toKstDateString } from '@/lib/kst';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { checkShipmentIdempotency } from '@/lib/logistics/shipmentIdempotency';
import {
  err,
  validateOrderBranchPermission,
  parseAndValidateOrderItems,
  resolveRequestedItems,
  calculateShipmentOrderItems,
  processWarehouseItems,
  applyWarehouseUpdates,
  checkExistingShipment,
} from './executeShipment.parts';
import { recordShipmentAccounting } from './shipmentAccounting';
import { docBranchUid, actorBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';
import { prepareLotShipmentInTx } from '@/lib/inventory/lots/lotShipment';
import { writeLotShipmentStatsInTx } from '@/lib/inventory/lots/lotShipmentWrite';
import { validateShipmentSerialsInTx, applyShipmentSerialsInTx } from '@/services/inventory/serials/shipmentSerials';
import { buildSerialValidationItems } from './executeShipmentSerials';
import type { ExecuteShipmentOptions, ExecuteShipmentResult } from './executeShipmentOptions';

declare module './executeShipmentOptions' {
  interface ExecuteShipmentOptions {
    nowMs?: number;
  }
}

export type { ExecuteShipmentOptions, ExecuteShipmentResult } from './executeShipmentOptions';

export async function executeShipment(
  db: any,
  options: ExecuteShipmentOptions
): Promise<ExecuteShipmentResult> {
  const {
    company_code, salesOrderId, warehouseId, lines, key = null, requestHash, shipmentRef,
    salesOrderRef, shipmentNo, uid, userRole = 'user', userBranch = '', callerRank = '사원',
    userName = '담당자', trackingNumber, carrierName, memo, clientName,
    financeOn = false, postingMode = null, existingShipmentRef, userData,
  } = options;

  const actorBranch = userData
    ? actorBranchUid(userData)
    : (userBranch ? actorBranchUid(userBranch) : await resolveActorBranchUid(db, company_code, uid));

  return await db.runTransaction(async (transaction: any) => {
    const targetShipmentRef = existingShipmentRef || shipmentRef;
    let existingData: any = null, finalShipmentNo = shipmentNo;

    if (existingShipmentRef) {
      const existCheck = await checkExistingShipment(transaction, existingShipmentRef, company_code, shipmentNo, requestHash);
      if (existCheck.idempotentResult) return existCheck.idempotentResult;
      existingData = existCheck.existingData;
      if (existingData?.shipment_no) finalShipmentNo = existingData.shipment_no;
    } else {
      const idem = await checkShipmentIdempotency(transaction, targetShipmentRef, key ?? null, requestHash);
      if (idem) return idem;
    }

    const salesOrderDoc = await transaction.get(salesOrderRef);
    if (!salesOrderDoc.exists) throw err('해당 수주 건을 찾을 수 없습니다.', 404);
    const salesData = salesOrderDoc.data()!;
    if (['CANCELED', 'CANCELLED', 'REJECTED'].includes(salesData.status)) throw err('취소되었거나 거부된 수주 건은 출하할 수 없습니다.', 409);
    if (salesData.status === 'PENDING' || salesData.status === 'PENDING_PRICE_APPROVAL') {
      throw err('승인되지 않은 수주는 출하할 수 없습니다.', 409, 'ORDER_NOT_APPROVED');
    }
    if (salesData.status === 'SHIPPED') throw err('이미 전량 출하 완료된 수주 건입니다.', 400);

    validateOrderBranchPermission(salesData, userBranch, userRole, callerRank);

    const branchUid = docBranchUid({ actor: actorBranch, source: salesData });

    const itemsSubSnap = await transaction.get(salesOrderRef.collection('Items'));
    const { hasSubcollection, currentOrderItems } = parseAndValidateOrderItems(salesData, itemsSubSnap);
    const requestedItems = resolveRequestedItems(currentOrderItems, lines);
    const { updatedOrderItems, calculatedShipmentAmount, calculatedSupplyAmount, calculatedVatAmount } =
      calculateShipmentOrderItems(currentOrderItems, requestedItems);

    const whItemsRef = db.collection('Companies').doc(company_code).collection('Lists').doc(warehouseId).collection('Items');
    const whUpdates = await processWarehouseItems(transaction, whItemsRef, warehouseId, requestedItems);

    const nowMs = options.nowMs ?? Date.now();
    const resolvedClientName = clientName || salesData.client_name || salesData.client || '기타';
    const lotShipment = await prepareLotShipmentInTx(transaction, db, {
      cc: company_code, warehouseId, requestedItems, whUpdates,
      body: {
        lines: options.lot?.lines || lines,
        ...(options.lot?.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: options.lot.lot_ack_unassigned } : {}),
        ...(options.lot?.lot_override_reason !== undefined ? { lot_override_reason: options.lot.lot_override_reason } : {}),
      },
      actor: { uid, role: userRole, name: userName }, nowMs,
      shipmentMeta: {
        shipment_id: targetShipmentRef.id, shipment_no: finalShipmentNo, sales_order_id: salesOrderId,
        client_id: salesData.client_id ?? null, client_name: resolvedClientName, by_name: userName, branch_uid: branchUid,
      },
    });

    if (financeOn && (calculatedSupplyAmount + calculatedVatAmount > 0)) {
      await assertMonthOpen(db, company_code, toKstDateString(new Date(nowMs)), transaction);
    }

    const serialMeta = {
      shipmentId: targetShipmentRef.id,
      shipmentNo: finalShipmentNo,
      clientId: salesData.client_id ?? options.serials?.clientId,
      clientName: resolvedClientName,
      uid,
    };
    const userSerialLines = options.serials?.lines || lines || options.items || [];
    const serialPlans = await validateShipmentSerialsInTx(
      transaction,
      db,
      company_code,
      warehouseId,
      buildSerialValidationItems(requestedItems, userSerialLines),
      serialMeta
    );

    applyWarehouseUpdates(
      transaction, db, company_code, warehouseId, whUpdates, uid, userName,
      salesData.order_number || salesOrderId, branchUid, undefined,
      lotShipment?.perItem, { uid, role: userRole }, nowMs
    );
    if (lotShipment) {
      writeLotShipmentStatsInTx(transaction, db, company_code, lotShipment.stats, nowMs);
    }
    if (serialPlans && serialPlans.length > 0) {
      applyShipmentSerialsInTx(transaction, serialPlans);
    }

    const isFullyShipped = updatedOrderItems.every((it: any) => it.remaining_qty === 0);
    if (hasSubcollection) {
      for (const oi of updatedOrderItems) {
        if (oi.ref) transaction.update(oi.ref, { shipped_qty: oi.shipped_qty, remaining_qty: oi.remaining_qty, updated_at: new Date(nowMs) });
      }
    }

    const finalBranchId = salesData.branch_id || userBranch || '본사';
    const statusToSet = isFullyShipped ? 'SHIPPED' : 'PARTIAL_SHIPPED';

    const shipmentPayload: any = {
      shipment_no: finalShipmentNo, sales_order_id: salesOrderId, sales_order_no: salesData.order_number || '', client_name: resolvedClientName,
      branch_id: finalBranchId, warehouse_id: warehouseId, carrier_name: carrierName || '', tracking_number: trackingNumber || '',
      items: requestedItems.map((it: any, idx: number) => {
        const itemObj: any = {
          item_id: it.item_id, item_name: it.item_name, spec: it.spec || '', qty: Number(it.qty) || 0, unit_price: Number(it.unit_price) || 0,
          total_price: (Number(it.qty) || 0) * (Number(it.unit_price) || 0),
          inventory_item_id: it.inventory_item_id || null, inventory_list_id: it.inventory_list_id || warehouseId,
        };
        const lineLot = lotShipment?.perLineLots?.[idx];
        if (lineLot) {
          itemObj.lots = lineLot.lots;
          itemObj.lot_unassigned_qty = lineLot.unassigned_qty;
        }
        return itemObj;
      }),
      total_amount: calculatedShipmentAmount, status: statusToSet, memo: memo || '', client_id: salesData.client_id ?? null,
      supply_amount: calculatedSupplyAmount, vat: calculatedVatAmount, shipped_at: new Date(nowMs), request_hash: requestHash,
    };

    if (lotShipment?.appliedOverride) {
      shipmentPayload.lot_override = lotShipment.appliedOverride;
    }

    if (existingShipmentRef) {
      const existingHistory = Array.isArray(existingData?.status_history) ? existingData.status_history : [];
      shipmentPayload.status_history = [...existingHistory, { status: statusToSet, at: new Date(nowMs), by: uid }];
      shipmentPayload.updated_at = new Date(nowMs);
      shipmentPayload.updated_by = uid;
      transaction.set(targetShipmentRef, shipmentPayload, { merge: true });
    } else {
      shipmentPayload.created_at = new Date(nowMs);
      shipmentPayload.created_by = uid;
      shipmentPayload.branch_uid = branchUid;
      transaction.set(targetShipmentRef, shipmentPayload);
    }

    recordShipmentAccounting(
      transaction, db, company_code, targetShipmentRef.id, salesOrderId,
      salesData, resolvedClientName, calculatedSupplyAmount, calculatedVatAmount,
      finalBranchId, uid, financeOn, postingMode, branchUid
    );

    transaction.update(salesOrderRef, {
      items: updatedOrderItems.map(({ ref, docId, ...rest }: any) => rest),
      status: isFullyShipped ? 'SHIPPED' : 'PARTIALLY_SHIPPED',
      shipped_at: new Date(nowMs),
      updated_at: new Date(nowMs),
    });

    const result: ExecuteShipmentResult = { shipmentId: targetShipmentRef.id, shipmentNo: finalShipmentNo };
    if (lotShipment) {
      result.lot_summary = lotShipment.lotSummary;
    }
    return result;
  });
}
