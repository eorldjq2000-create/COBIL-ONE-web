import { FieldValue } from 'firebase-admin/firestore';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { assertLotsAllowed, readLotOutCtx, lotPlanFromBody } from '@/lib/inventory/lots/wireLotOut';
import { withLotMismatchMark } from '@/lib/inventory/lots/lotMismatch';
import { assertAvailable } from '@/lib/inventory/availableQty';
import { docBranchUid } from '@/lib/branch/docBranch';
import type { SubcontractOrder } from '@/lib/production/subcontract/types';

export interface IssueMaterialItemInput {
  item_id: string;
  qty: number;
  lots?: any[];
}

export interface IssueSubcontractMaterialsInput {
  order_id: string;
  source_warehouse_id?: string;
  items: IssueMaterialItemInput[];
}

export async function issueSubcontractMaterials(
  db: any,
  company_code: string,
  input: IssueSubcontractMaterialsInput,
  actor: { uid: string; role?: string; userData?: any }
): Promise<SubcontractOrder> {
  const companyRef = db.collection('Companies').doc(company_code);
  const orderRef = companyRef.collection('SubcontractOrders').doc(input.order_id);

  let updatedOrder!: SubcontractOrder;

  await db.runTransaction(async (transaction: any) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists) {
      throw Object.assign(new Error('외주 발주서를 찾을 수 없습니다.'), { status: 404 });
    }
    const orderData = orderSnap.data() as SubcontractOrder;
    if (orderData.status === 'CANCELLED' || orderData.status === 'SETTLED') {
      throw Object.assign(new Error(`현재 상태(${orderData.status})에서는 자재를 출고할 수 없습니다.`), { status: 409 });
    }

    const sourceWhId = input.source_warehouse_id || orderData.source_warehouse_id;
    const destWhId = orderData.warehouse_id;
    if (!sourceWhId || !destWhId) {
      throw Object.assign(new Error('출발 또는 도착 외주 창고가 설정되지 않았습니다.'), { status: 400 });
    }

    const buffer = createStockTxBuffer();
    const updatedMaterials = [...orderData.materials];

    for (const itemInput of input.items) {
      const issueQty = Number(itemInput.qty);
      if (isNaN(issueQty) || issueQty <= 0) continue;

      const matIndex = updatedMaterials.findIndex((m) => m.item_id === itemInput.item_id);
      if (matIndex === -1) {
        throw Object.assign(new Error(`발주서에 포함되지 않은 자재입니다. (ID: ${itemInput.item_id})`), { status: 400 });
      }

      // 1. 출발 창고 재고 확인 및 출고
      const sourceItemRef = companyRef.collection('Lists').doc(sourceWhId).collection('Items').doc(itemInput.item_id);
      const sourceSnap = await transaction.get(sourceItemRef);
      if (!sourceSnap.exists) {
        throw Object.assign(new Error(`출발 창고에 해당 자재가 없습니다. (${updatedMaterials[matIndex].item_name})`), { status: 400 });
      }
      const sourceItem = sourceSnap.data();
      assertLotsAllowed(sourceItem, itemInput.lots);
      if (Number(sourceItem?.qc_hold_qty || 0) > 0) {
        assertAvailable(sourceItem, issueQty, sourceItem.item_name || itemInput.item_id);
      }
      const currentSrcQty = Number(sourceItem.quantity || 0);
      if (currentSrcQty < issueQty) {
        throw Object.assign(new Error(`[출고 차단] 재고가 부족합니다. (현재: ${currentSrcQty}, 요청: ${issueQty})`), { status: 400 });
      }

      const lotPlan = lotPlanFromBody(itemInput.lots, itemInput);
      const lotCtx = await readLotOutCtx(transaction, db, company_code, sourceWhId, itemInput.item_id, sourceItem);
      const outTxRef = companyRef.collection('Inventory_Transactions').doc();

      applyStockChangeInTx(transaction, buffer, {
        itemRef: sourceItemRef,
        item: sourceItem,
        prevQty: currentSrcQty,
        nextQty: currentSrcQty - issueQty,
        fallbackName: sourceItem.item_name || updatedMaterials[matIndex].item_name,
        itemExtra: { updated_at: FieldValue.serverTimestamp() },
        itRef: outTxRef,
        itDoc: {
          company_code,
          item_id: itemInput.item_id,
          item_name: sourceItem.item_name || updatedMaterials[matIndex].item_name,
          list_id: sourceWhId,
          type: 'OUT',
          sub_type: '사급출고',
          quantity: issueQty,
          previous_quantity: currentSrcQty,
          new_quantity: currentSrcQty - issueQty,
          memo: `[사급출고] 외주발주 ${orderData.no}`,
          created_at: FieldValue.serverTimestamp(),
          created_by: actor.uid,
          branch_uid: docBranchUid({ actor: actor.userData, source: sourceItem }),
        },
        lotPurpose: 'TRANSFER_OUT',
        lotPlan,
        lotCtx,
        actor: { uid: actor.uid, role: actor.role || 'staff' },
      });

      // 2. 외주처 가상 창고에 자재 입고 (동일 SKU/아이디 검색)
      const destItemsRef = companyRef.collection('Lists').doc(destWhId).collection('Items');
      const destQuery = destItemsRef.where('sku_code', '==', updatedMaterials[matIndex].sku_code).limit(1);
      const destQuerySnap = await transaction.get(destQuery);
      const inTxRef = companyRef.collection('Inventory_Transactions').doc();

      if (!destQuerySnap.empty) {
        const destDoc = destQuerySnap.docs[0];
        const destData = destDoc.data();
        const currentDestQty = Number(destData.quantity || 0);
        applyStockChangeInTx(transaction, buffer, {
          itemRef: destDoc.ref,
          item: destData,
          prevQty: currentDestQty,
          nextQty: currentDestQty + issueQty,
          fallbackName: updatedMaterials[matIndex].item_name,
          inbound: { qty: issueQty, unitCost: null },
          itemExtra: { updated_at: FieldValue.serverTimestamp() },
          itRef: inTxRef,
          itDoc: {
            company_code,
            item_id: destDoc.id,
            item_name: updatedMaterials[matIndex].item_name,
            list_id: destWhId,
            type: 'IN',
            sub_type: '사급입고',
            quantity: issueQty,
            previous_quantity: currentDestQty,
            new_quantity: currentDestQty + issueQty,
            memo: `[사급입고] 외주발주 ${orderData.no}`,
            created_at: FieldValue.serverTimestamp(),
            created_by: actor.uid,
            branch_uid: docBranchUid({ actor: actor.userData }),
          },
          noAlarm: true,
        });
      } else {
        const newDestRef = destItemsRef.doc(itemInput.item_id);
        applyStockChangeInTx(transaction, buffer, {
          itemRef: newDestRef,
          prevQty: 0,
          nextQty: issueQty,
          mode: 'create',
          fallbackName: updatedMaterials[matIndex].item_name,
          itemExtra: {
            item_name: updatedMaterials[matIndex].item_name,
            sku_code: updatedMaterials[matIndex].sku_code,
            price: Number(sourceItem.price || 0),
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
            created_by: actor.uid,
            is_deleted: false,
          },
          itRef: inTxRef,
          itDoc: {
            company_code,
            item_id: itemInput.item_id,
            item_name: updatedMaterials[matIndex].item_name,
            list_id: destWhId,
            type: 'IN',
            sub_type: '사급입고',
            quantity: issueQty,
            previous_quantity: 0,
            new_quantity: issueQty,
            memo: `[사급입고] 외주발주 ${orderData.no}`,
            created_at: FieldValue.serverTimestamp(),
            created_by: actor.uid,
            branch_uid: docBranchUid({ actor: actor.userData }),
          },
          noAlarm: true,
        });
      }

      updatedMaterials[matIndex].issued_qty = (updatedMaterials[matIndex].issued_qty || 0) + issueQty;
    }

    const nextStatus = orderData.status === 'DRAFT' ? 'ISSUED' : orderData.status;
    const patchData: Record<string, any> = {
      materials: updatedMaterials,
      status: nextStatus,
      updated_at: FieldValue.serverTimestamp(),
    };
    transaction.update(orderRef, patchData);
    updatedOrder = { ...orderData, ...patchData };
  });

  return updatedOrder;
}
