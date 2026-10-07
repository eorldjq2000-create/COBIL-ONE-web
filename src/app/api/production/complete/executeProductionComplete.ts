import { Transaction, FieldValue, Firestore } from 'firebase-admin/firestore';
import { resolveYield } from './productionYield';
import { matchInventoryItem } from '@/lib/production/matchInventoryItem';
import { assertAvailable } from '@/lib/inventory/availableQty';
import { stockChangeFor } from '@/lib/inventory/stockChangeFor';
import { toKstDateString } from '@/lib/kst';

interface RawMaterialItem {
  name?: string; raw_material_name?: string; item_name?: string; required_qty?: number; required_quantity?: number; qty?: number; unit?: string; sku_code?: string; raw_material_id?: string;
}
interface ProductionOrderData {
  product_name?: string; item_name?: string; order_no?: string; target_qty?: number; planned_qty?: number; quantity?: number;
  warehouse_id?: string; warehouse_name?: string; unit?: string; required_materials?: RawMaterialItem[]; materials?: RawMaterialItem[];
  product_code?: string; sku_code?: string; [key: string]: unknown;
}

interface InventoryDocItem {
  id: string; item_name?: string; sku_code?: string; quantity?: number; [key: string]: unknown;
}

interface MaterialRefAction {
  ref: FirebaseFirestore.DocumentReference; decreaseQty: number; invItem: InventoryDocItem;
}

interface ExecuteProductionCompleteParams {
  db: Firestore; targetCompanyCode: string; orderId: string; idempotencyKey: string;
  orderData: ProductionOrderData; whId: string; verifiedUid: string;
  good_qty?: number; defect_qty?: number;
}

export async function executeProductionComplete({
  db, targetCompanyCode, orderId, idempotencyKey, orderData, whId, verifiedUid, good_qty, defect_qty
}: ExecuteProductionCompleteParams): Promise<void> {
  const companyRef = db.collection('Companies').doc(targetCompanyCode);
  const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
  const orderRef = companyRef.collection('ProductionOrders').doc(orderId);

  await db.runTransaction(async (transaction: Transaction) => {
    // 1. 모든 읽기(Read) 작업 선행
    const keyDoc = await transaction.get(idempotencyRef);
    if (keyDoc.exists) throw new Error("ALREADY_PROCESSED");

    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists) throw new Error("VALIDATION_ERROR: 해당 생산지시를 찾을 수 없습니다.");
    const freshOrder = (orderSnap.data() || orderData) as ProductionOrderData;

    if (freshOrder.status === 'COMPLETED') throw new Error("ALREADY_COMPLETED");

    const effectiveQty = freshOrder.planned_qty ?? freshOrder.target_qty ?? freshOrder.quantity;
    if (effectiveQty == null || isNaN(Number(effectiveQty)) || Number(effectiveQty) <= 0) {
      throw new Error("VALIDATION_ERROR: 생산 수량이 유효하지 않거나 누락되었습니다.");
    }
    const finalQty = Number(effectiveQty);
    const productName = String(freshOrder.product_name || freshOrder.item_name || '').trim();
    if (!productName) throw new Error("VALIDATION_ERROR: 생산 제품명이 누락되었습니다.");

    const { good: goodQty, defect: defectQty } = resolveYield({
      planned: finalQty, good: good_qty, defect: defect_qty,
    });

    const targetWhId = freshOrder.warehouse_id || whId;
    if (!targetWhId) throw new Error("VALIDATION_ERROR: 작업 창고가 지정되지 않았습니다.");
    const targetWhName = freshOrder.warehouse_name || orderData.warehouse_name || '';

    const rawMats = freshOrder.required_materials ?? freshOrder.materials;
    if (!rawMats || !Array.isArray(rawMats)) {
      throw new Error("VALIDATION_ERROR: 투입 자재 목록 정보가 올바르지 않습니다.");
    }

    const invQuery = companyRef.collection('Lists').doc(targetWhId).collection('Items');
    const invSnap = await transaction.get(invQuery);
    const inventoryDocs: InventoryDocItem[] = invSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    const materialRefs: MaterialRefAction[] = [];
    for (const rm of rawMats) {
      const matName = String(rm.name || rm.raw_material_name || rm.item_name || '').trim();
      const reqQty = Number(rm.required_qty ?? rm.required_quantity ?? rm.qty);
      if (!matName || isNaN(reqQty) || reqQty < 0) {
        throw new Error("VALIDATION_ERROR: 자재 항목의 이름 또는 소요량이 유효하지 않습니다.");
      }
      if (reqQty === 0) continue;

      const matSku = rm.sku_code || (
        rm.raw_material_id && rm.raw_material_id !== matName ? rm.raw_material_id : undefined
      );
      const invItem = matchInventoryItem(inventoryDocs, { sku_code: matSku, name: matName });
      if (!invItem) throw new Error(`[${matName}] 자재가 ${targetWhName || targetWhId} 창고에 존재하지 않습니다.`);
      if (Number(invItem.qc_hold_qty || 0) > 0) {
        assertAvailable(invItem, reqQty, matName);
      }
      if ((invItem.quantity || 0) < reqQty) {
        throw new Error(`[${matName}] 자재가 부족합니다. (현재: ${invItem.quantity || 0}, 필요: ${reqQty})`);
      }
      materialRefs.push({
        ref: companyRef.collection('Lists').doc(targetWhId).collection('Items').doc(invItem.id),
        decreaseQty: reqQty,
        invItem
      });
    }

    const prdCode = typeof freshOrder.product_code === 'string' ? freshOrder.product_code : '';
    const prdSku = typeof freshOrder.sku_code === 'string' ? freshOrder.sku_code : prdCode;
    const productInvItem = matchInventoryItem(
      inventoryDocs,
      { sku_code: prdSku.trim() || undefined, name: productName },
      { allowNotFound: true }
    );
    const dateStr = toKstDateString();

    // 2. 모든 쓰기 작업 실행 (읽기 완료 후)
    for (const mat of materialRefs) {
      const prev = mat.invItem.quantity || 0, chg = stockChangeFor(mat.invItem, prev, prev - mat.decreaseQty);
      transaction.update(mat.ref, { quantity: prev - mat.decreaseQty, updated_at: FieldValue.serverTimestamp(), ...chg.itemPatch });

      const txRef = companyRef.collection('Inventory_Transactions').doc();
      transaction.set(txRef, {
        company_code: targetCompanyCode,
        type: 'OUT',
        sub_type: '생산출고',
        item_id: mat.invItem.id,
        item_name: mat.invItem.item_name || '',
        warehouse_id: targetWhId,
        warehouse_name: targetWhName,
        quantity: mat.decreaseQty,
        date: dateStr,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        note: `[${productName}] 생산 출고`, ...chg.txPatch
      });
    }

    if (goodQty > 0) {
      if (productInvItem) {
        const pRef = companyRef.collection('Lists').doc(targetWhId).collection('Items').doc(productInvItem.id);
        const prevP = productInvItem.quantity || 0;
        const pChg = stockChangeFor(productInvItem, prevP, prevP + goodQty, { qty: goodQty, unitCost: null }, productName);
        transaction.update(pRef, { quantity: prevP + goodQty, updated_at: FieldValue.serverTimestamp(), ...pChg.itemPatch });
        const txRef = companyRef.collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code: targetCompanyCode,
          type: 'IN',
          sub_type: '생산입고',
          item_id: productInvItem.id,
          item_name: productInvItem.item_name || productName,
          warehouse_id: targetWhId,
          warehouse_name: targetWhName,
          quantity: goodQty,
          date: dateStr,
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          note: '생산 완료 입고'
        });
      } else {
        const newInvRef = companyRef.collection('Lists').doc(targetWhId).collection('Items').doc();
        transaction.set(newInvRef, {
          company_code: targetCompanyCode,
          item_name: productName,
          warehouse_id: targetWhId,
          warehouse_name: targetWhName,
          quantity: goodQty, status: stockChangeFor(null, 0, goodQty, undefined, productName).itemPatch.status,
          ...(prdSku.trim() ? { sku_code: prdSku.trim() } : {}),
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          updated_at: FieldValue.serverTimestamp(),
        });
        const txRef = companyRef.collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code: targetCompanyCode,
          type: 'IN',
          sub_type: '생산입고',
          item_id: newInvRef.id,
          item_name: productName,
          warehouse_id: targetWhId,
          warehouse_name: targetWhName,
          quantity: goodQty,
          date: dateStr,
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          note: '생산 완료 입고 (신규 생성)'
        });
      }
    }

    transaction.update(orderRef, {
      status: 'COMPLETED',
      good_qty: goodQty,
      defect_qty: defectQty,
      completed_at: FieldValue.serverTimestamp(),
      completed_by: verifiedUid,
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.set(idempotencyRef, {
      processedAt: new Date().toISOString(), path: '/api/production/complete', method: 'POST',
    });
  });
}
