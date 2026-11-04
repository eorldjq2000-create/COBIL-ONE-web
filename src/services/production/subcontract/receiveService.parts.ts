import { FieldValue } from 'firebase-admin/firestore';
import { applyStockChangeInTx, type StockTxWriter, type StockTxBuffer } from '@/lib/inventory/applyStockChange';
import { docBranchUid } from '@/lib/branch/docBranch';
import type { SubcontractOrder, SubcontractMaterial } from '@/lib/production/subcontract/types';

export function recordFinishedInboundInTx(
  transaction: StockTxWriter,
  buffer: StockTxBuffer,
  destDoc: any,
  destItemsRef: any,
  orderData: SubcontractOrder,
  destWhId: string,
  goodQty: number,
  company_code: string,
  inTxRef: any,
  actor: { uid: string; userData?: any }
) {
  if (destDoc) {
    const currentQty = Number(destDoc.data()?.quantity || 0);
    applyStockChangeInTx(transaction, buffer, {
      itemRef: destDoc.ref,
      item: destDoc.data(),
      prevQty: currentQty,
      nextQty: currentQty + goodQty,
      fallbackName: orderData.item_name,
      inbound: { qty: goodQty, unitCost: orderData.unit_price },
      itemExtra: { updated_at: FieldValue.serverTimestamp() },
      itRef: inTxRef,
      itDoc: {
        company_code,
        item_id: destDoc.id,
        item_name: orderData.item_name,
        list_id: destWhId,
        type: 'IN',
        sub_type: '외주가공입고',
        quantity: goodQty,
        previous_quantity: currentQty,
        new_quantity: currentQty + goodQty,
        memo: `[외주가공입고] 발주 ${orderData.no}`,
        created_at: FieldValue.serverTimestamp(),
        created_by: actor.uid,
        branch_uid: docBranchUid({ actor: actor.userData }),
      },
      noAlarm: true,
    });
  } else {
    const newDocRef = destItemsRef.doc(orderData.item_id);
    applyStockChangeInTx(transaction, buffer, {
      itemRef: newDocRef,
      prevQty: 0,
      nextQty: goodQty,
      mode: 'create',
      fallbackName: orderData.item_name,
      itemExtra: {
        item_name: orderData.item_name,
        sku_code: orderData.sku_code,
        price: orderData.unit_price,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
        created_by: actor.uid,
        is_deleted: false,
      },
      itRef: inTxRef,
      itDoc: {
        company_code,
        item_id: orderData.item_id,
        item_name: orderData.item_name,
        list_id: destWhId,
        type: 'IN',
        sub_type: '외주가공입고',
        quantity: goodQty,
        previous_quantity: 0,
        new_quantity: goodQty,
        memo: `[외주가공입고] 발주 ${orderData.no}`,
        created_at: FieldValue.serverTimestamp(),
        created_by: actor.uid,
        branch_uid: docBranchUid({ actor: actor.userData }),
      },
      noAlarm: true,
    });
  }
}

export function deductMaterialConsumptionInTx(
  transaction: StockTxWriter,
  buffer: StockTxBuffer,
  subDoc: any,
  mat: SubcontractMaterial,
  totalDeduct: number,
  subWhId: string,
  company_code: string,
  orderNo: string,
  outTxRef: any,
  actor: { uid: string; userData?: any }
) {
  const curSubQty = Number(subDoc.data()?.quantity || 0);
  applyStockChangeInTx(transaction, buffer, {
    itemRef: subDoc.ref,
    item: subDoc.data(),
    prevQty: curSubQty,
    nextQty: curSubQty - totalDeduct,
    fallbackName: mat.item_name,
    itemExtra: { updated_at: FieldValue.serverTimestamp() },
    itRef: outTxRef,
    itDoc: {
      company_code,
      item_id: subDoc.id,
      item_name: mat.item_name,
      list_id: subWhId,
      type: 'OUT',
      sub_type: '외주자재소요',
      quantity: totalDeduct,
      previous_quantity: curSubQty,
      new_quantity: curSubQty - totalDeduct,
      memo: `[외주소요/손실] 발주 ${orderNo}`,
      created_at: FieldValue.serverTimestamp(),
      created_by: actor.uid,
      branch_uid: docBranchUid({ actor: actor.userData }),
    },
    noAlarm: true,
  });
}
