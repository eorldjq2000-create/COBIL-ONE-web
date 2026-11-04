import { FieldValue } from 'firebase-admin/firestore';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { docBranchUid } from '@/lib/branch/docBranch';
import { assertReceiptNotExceedingOrder } from '@/lib/production/subcontract/subcontractInvariants';
import type { SubcontractOrder, SubcontractReceipt } from '@/lib/production/subcontract/types';
import { createInspection } from '@/services/qms/inspections/createInspection';
import { recordFinishedInboundInTx, deductMaterialConsumptionInTx } from './receiveService.parts';

export interface ReceiveSubcontractGoodsInput {
  order_id: string;
  dest_warehouse_id?: string;
  good_qty: number;
  defect_qty?: number;
  loss_by_material?: Record<string, number>;
  request_qms_inspection?: boolean;
}

export async function receiveSubcontractGoods(
  db: any,
  company_code: string,
  input: ReceiveSubcontractGoodsInput,
  actor: { uid: string; name?: string; role?: string; userData?: any }
): Promise<{ order: SubcontractOrder; receipt: SubcontractReceipt; inspection_id?: string | null }> {
  const companyRef = db.collection('Companies').doc(company_code);
  const orderRef = companyRef.collection('SubcontractOrders').doc(input.order_id);
  const goodQty = Number(input.good_qty);
  const defectQty = Number(input.defect_qty || 0);

  let updatedOrder!: SubcontractOrder;
  let receiptRecord!: SubcontractReceipt;

  await db.runTransaction(async (transaction: any) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists) {
      throw Object.assign(new Error('외주 발주서를 찾을 수 없습니다.'), { status: 404 });
    }
    const orderData = orderSnap.data() as SubcontractOrder;
    if (orderData.status === 'CANCELLED' || orderData.status === 'SETTLED') {
      throw Object.assign(new Error(`현재 상태(${orderData.status})에서는 입고할 수 없습니다.`), { status: 409 });
    }

    assertReceiptNotExceedingOrder(orderData, goodQty, defectQty);

    const destWhId = input.dest_warehouse_id || orderData.dest_warehouse_id || orderData.source_warehouse_id;
    const subWhId = orderData.warehouse_id;
    const buffer = createStockTxBuffer();
    const updatedMaterials = [...orderData.materials];

    // 가공품 완제품 입고
    if (goodQty > 0) {
      const destItemsRef = companyRef.collection('Lists').doc(destWhId).collection('Items');
      const destQuery = destItemsRef.where('sku_code', '==', orderData.sku_code).limit(1);
      const destSnap = await transaction.get(destQuery);
      const destDoc = destSnap.empty ? null : destSnap.docs[0];
      const inTxRef = companyRef.collection('Inventory_Transactions').doc();
      recordFinishedInboundInTx(transaction, buffer, destDoc, destItemsRef, orderData, destWhId, goodQty, company_code, inTxRef, actor);
    }

    // 소요 자재 외주처 차감
    for (const mat of updatedMaterials) {
      const consumeQty = (goodQty + defectQty) * mat.qty_per_unit;
      const lossQty = Number(input.loss_by_material?.[mat.item_id] || 0);
      const totalDeduct = consumeQty + lossQty;

      if (totalDeduct > 0) {
        const subItemsRef = companyRef.collection('Lists').doc(subWhId).collection('Items');
        const subSnap = await transaction.get(subItemsRef.where('sku_code', '==', mat.sku_code).limit(1));
        if (!subSnap.empty) {
          const outTxRef = companyRef.collection('Inventory_Transactions').doc();
          deductMaterialConsumptionInTx(transaction, buffer, subSnap.docs[0], mat, totalDeduct, subWhId, company_code, orderData.no, outTxRef, actor);
        }
        mat.consumed_qty = (mat.consumed_qty || 0) + consumeQty;
        mat.loss_qty = (mat.loss_qty || 0) + lossQty;
      }
    }

    const nextReceivedQty = (orderData.received_qty || 0) + goodQty;
    const nextDefectQty = (orderData.defect_qty || 0) + defectQty;
    const isCompleted = nextReceivedQty >= orderData.qty;
    const nextStatus = isCompleted ? 'RECEIVED' : 'PARTIAL_RECEIVED';

    const receiptRef = companyRef.collection('SubcontractReceipts').doc();
    receiptRecord = {
      id: receiptRef.id,
      order_id: orderData.id,
      received_qty: goodQty,
      defect_qty: defectQty,
      loss_by_material: input.loss_by_material || {},
      received_at: new Date().toISOString(),
      created_by: actor.uid,
      branch_uid: docBranchUid({ actor: actor.userData }),
    };
    transaction.set(receiptRef, receiptRecord);

    const patchData: Record<string, any> = {
      received_qty: nextReceivedQty,
      defect_qty: nextDefectQty,
      materials: updatedMaterials,
      status: nextStatus,
      updated_at: FieldValue.serverTimestamp(),
    };
    transaction.update(orderRef, patchData);
    updatedOrder = { ...orderData, ...patchData };
  });

  let inspectionId: string | null = null;
  if (input.request_qms_inspection && goodQty > 0) {
    try {
      const inspRes = await createInspection({
        body: {
          pending: true,
          lot_size: goodQty,
          inspection_type: 'INCOMING',
          item: { id: updatedOrder.item_id, name: updatedOrder.item_name, sku_code: updatedOrder.sku_code },
          warehouse_id: input.dest_warehouse_id || updatedOrder.dest_warehouse_id,
        },
        idemKey: `SUBCONTRACT_RECV_${receiptRecord.id}`,
        companyRef,
        coll: companyRef.collection('Inspections'),
        uid: actor.uid,
        user_name: actor.name,
        actor: actor.userData,
      });
      const data = await inspRes.json();
      if (data?.inspectionId) {
        inspectionId = data.inspectionId;
        await companyRef.collection('SubcontractReceipts').doc(receiptRecord.id).update({ inspection_id: inspectionId });
        receiptRecord.inspection_id = inspectionId;
      }
    } catch {
      // QMS inspection connection optional fallback
    }
  }

  return { order: updatedOrder, receipt: receiptRecord, inspection_id: inspectionId };
}
