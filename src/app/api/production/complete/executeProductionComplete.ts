import { Transaction, FieldValue, Firestore } from 'firebase-admin/firestore';

interface ProductionOrderData {
  product_name?: string;
  order_no?: string;
  target_qty?: number;
  planned_qty?: number;
  warehouse_name?: string;
  unit?: string;
  required_materials?: { name: string; required_qty: number; unit?: string }[];
  [key: string]: unknown;
}

interface InventoryDocItem {
  id: string;
  item_name?: string;
  quantity?: number;
  [key: string]: unknown;
}

interface MaterialRefAction {
  ref: FirebaseFirestore.DocumentReference;
  decreaseQty: number;
  invItem: InventoryDocItem;
}

interface ExecuteProductionCompleteParams {
  db: Firestore;
  targetCompanyCode: string;
  orderId: string;
  idempotencyKey: string;
  orderData: ProductionOrderData;
  whId: string;
  verifiedUid: string;
}

export async function executeProductionComplete({
  db, targetCompanyCode, orderId, idempotencyKey, orderData, whId, verifiedUid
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
    const freshOrder = orderSnap.data() || orderData;

    // 트랜잭션 내부에서 COMPLETED 검증 (이중 완료 원천 차단)
    if (freshOrder.status === 'COMPLETED') throw new Error("ALREADY_COMPLETED");

    // 수량 확인: planned_qty ?? target_qty ?? quantity
    const effectiveQty = freshOrder.planned_qty ?? freshOrder.target_qty ?? freshOrder.quantity;
    if (effectiveQty == null || isNaN(Number(effectiveQty)) || Number(effectiveQty) <= 0) {
      throw new Error("VALIDATION_ERROR: 생산 수량이 유효하지 않거나 누락되었습니다.");
    }
    const finalQty = Number(effectiveQty);
    const productName = String(freshOrder.product_name || freshOrder.item_name || '').trim();
    if (!productName) throw new Error("VALIDATION_ERROR: 생산 제품명이 누락되었습니다.");

    const targetWhId = freshOrder.warehouse_id || whId;
    if (!targetWhId) throw new Error("VALIDATION_ERROR: 작업 창고가 지정되지 않았습니다.");
    const targetWhName = freshOrder.warehouse_name || orderData.warehouse_name || '';

    // 자재 확인: required_materials ?? materials
    const rawMats = freshOrder.required_materials ?? freshOrder.materials;
    if (!rawMats || !Array.isArray(rawMats)) {
      throw new Error("VALIDATION_ERROR: 투입 자재 목록 정보가 올바르지 않습니다.");
    }

    // 창고 인벤토리 로드
    const invQuery = companyRef.collection('Lists').doc(targetWhId).collection('Items');
    const invSnap = await transaction.get(invQuery);
    const inventoryDocs: InventoryDocItem[] = invSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // 자재 검증
    const materialRefs: MaterialRefAction[] = [];
    for (const rm of rawMats) {
      const matName = String((rm as any).name || (rm as any).raw_material_name || (rm as any).item_name || '').trim();
      const reqQty = Number((rm as any).required_qty ?? (rm as any).required_quantity ?? (rm as any).qty);
      if (!matName || isNaN(reqQty) || reqQty < 0) {
        throw new Error("VALIDATION_ERROR: 자재 항목의 이름 또는 소요량이 유효하지 않습니다.");
      }
      if (reqQty === 0) continue;

      const invItem = inventoryDocs.find(inv => inv.item_name === matName);
      if (!invItem) throw new Error(`[${matName}] 자재가 ${targetWhName || targetWhId} 창고에 존재하지 않습니다.`);
      if ((invItem.quantity || 0) < reqQty) {
        throw new Error(`[${matName}] 자재가 부족합니다. (현재: ${invItem.quantity || 0}, 필요: ${reqQty})`);
      }
      materialRefs.push({
        ref: companyRef.collection('Lists').doc(targetWhId).collection('Items').doc(invItem.id),
        decreaseQty: reqQty,
        invItem
      });
    }

    const productInvItem = inventoryDocs.find(inv => inv.item_name === productName);
    const dateStr = new Date().toISOString().split('T')[0];

    // 2. 모든 쓰기 작업 실행 (읽기 완료 후)
    for (const mat of materialRefs) {
      transaction.update(mat.ref, {
        quantity: (mat.invItem.quantity || 0) - mat.decreaseQty,
        updated_at: FieldValue.serverTimestamp()
      });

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
        note: `[${productName}] 생산 출고`
      });
    }

    // 완성품 입고
    if (productInvItem) {
      const pRef = companyRef.collection('Lists').doc(targetWhId).collection('Items').doc(productInvItem.id);
      transaction.update(pRef, {
        quantity: (productInvItem.quantity || 0) + finalQty,
        updated_at: FieldValue.serverTimestamp()
      });
      const txRef = companyRef.collection('Inventory_Transactions').doc();
      transaction.set(txRef, {
        company_code: targetCompanyCode,
        type: 'IN',
        sub_type: '생산입고',
        item_id: productInvItem.id,
        item_name: productInvItem.item_name || productName,
        warehouse_id: targetWhId,
        warehouse_name: targetWhName,
        quantity: finalQty,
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
        quantity: finalQty,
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
        quantity: finalQty,
        date: dateStr,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        note: '생산 완료 입고 (신규 생성)'
      });
    }

    transaction.update(orderRef, {
      status: 'COMPLETED',
      completed_at: FieldValue.serverTimestamp(),
      completed_by: verifiedUid,
      updated_at: FieldValue.serverTimestamp()
    });

    transaction.set(idempotencyRef, {
      processedAt: new Date().toISOString(),
      path: "/api/production/complete",
      method: "POST"
    });
  });
}
