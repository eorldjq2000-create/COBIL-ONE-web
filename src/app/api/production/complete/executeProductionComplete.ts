import { Transaction, FieldValue } from 'firebase-admin/firestore';
import { Firestore } from 'firebase-admin/firestore';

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
  sku_code?: string;
  quantity?: number;
  unit?: string;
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
  db,
  targetCompanyCode,
  orderId,
  idempotencyKey,
  orderData,
  whId,
  verifiedUid,
}: ExecuteProductionCompleteParams): Promise<void> {
  const companyRef = db.collection('Companies').doc(targetCompanyCode);
  const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
  const orderRef = companyRef.collection('ProductionOrders').doc(orderId);

  await db.runTransaction(async (transaction: Transaction) => {
    const keyDoc = await transaction.get(idempotencyRef);
    if (keyDoc.exists) {
      throw new Error("ALREADY_PROCESSED");
    }

    // 2. 창고 인벤토리 로드
    const invQuery = companyRef.collection('Lists').doc(whId).collection('Items');
    const invSnap = await transaction.get(invQuery);
    
    const inventoryDocs: InventoryDocItem[] = invSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const requiredMats = orderData.required_materials || [];

    const materialRefs: MaterialRefAction[] = [];
    let errorMessage: string | null = null;

    // 3. 자재 검증
    for (const rm of requiredMats) {
      const invItem = inventoryDocs.find(inv => inv.item_name === rm.name);
      if (!invItem) {
        errorMessage = `[${rm.name}] 자재가 ${orderData.warehouse_name} 창고에 존재하지 않습니다.`;
        break;
      }
      if ((invItem.quantity || 0) < rm.required_qty) {
        errorMessage = `[${rm.name}] 자재가 부족합니다. (현재: ${invItem.quantity || 0}, 필요: ${rm.required_qty})`;
        break;
      }
      materialRefs.push({ 
        ref: db.collection('Companies').doc(targetCompanyCode).collection('Lists').doc(whId).collection('Items').doc(invItem.id), 
        decreaseQty: rm.required_qty, 
        invItem 
      });
    }

    if (errorMessage) {
      throw new Error(errorMessage);
    }

    // 4. 제품 인벤토리 확인
    const productInvItem = inventoryDocs.find(inv => inv.item_name === orderData.product_name);
    const dateStr = new Date().toISOString().split('T')[0];

    // 5. 쓰기 작업 예약
    for (const mat of materialRefs) {
      // 자재 차감
      transaction.update(mat.ref, { 
        quantity: (mat.invItem.quantity || 0) - mat.decreaseQty,
        updated_at: FieldValue.serverTimestamp() 
      });
      
      // 자재 출고 기록
      const txRef = db.collection('Companies').doc(targetCompanyCode).collection('Inventory_Transactions').doc();
      transaction.set(txRef, {
        company_code: targetCompanyCode,
        type: 'OUT',
        sub_type: '생산출고',
        item_id: mat.invItem.id,
        item_name: mat.invItem.item_name,
        warehouse_id: whId,
        warehouse_name: orderData.warehouse_name,
        quantity: mat.decreaseQty,
        date: dateStr,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        note: `[${orderData.product_name}] 생산 출고`
      });
    }

    // 완성품 입고
    if (productInvItem) {
      const pRef = db.collection('Companies').doc(targetCompanyCode).collection('Lists').doc(whId).collection('Items').doc(productInvItem.id);
      transaction.update(pRef, {
        quantity: (productInvItem.quantity || 0) + Number(orderData.planned_qty || orderData.target_qty || 0),
        updated_at: FieldValue.serverTimestamp()
      });
      
      const txRef = db.collection('Companies').doc(targetCompanyCode).collection('Inventory_Transactions').doc();
      transaction.set(txRef, {
        company_code: targetCompanyCode,
        type: 'IN',
        sub_type: '생산입고',
        item_id: productInvItem.id,
        item_name: productInvItem.item_name,
        warehouse_id: whId,
        warehouse_name: orderData.warehouse_name,
        quantity: orderData.planned_qty,
        date: dateStr,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        note: `생산 완료 입고`
      });
    } else {
      // 제품 새로 생성
      const newInvRef = db.collection('Companies').doc(targetCompanyCode).collection('Lists').doc(whId).collection('Items').doc();
      transaction.set(newInvRef, {
        company_code: targetCompanyCode,
        item_name: orderData.product_name,
        warehouse_id: whId,
        warehouse_name: orderData.warehouse_name,
        quantity: orderData.planned_qty,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        updated_at: FieldValue.serverTimestamp(),
      });
      
      const txRef = db.collection('Companies').doc(targetCompanyCode).collection('Inventory_Transactions').doc();
      transaction.set(txRef, {
        company_code: targetCompanyCode,
        type: 'IN',
        sub_type: '생산입고',
        item_id: newInvRef.id,
        item_name: orderData.product_name,
        warehouse_id: whId,
        warehouse_name: orderData.warehouse_name,
        quantity: orderData.planned_qty,
        date: dateStr,
        created_at: FieldValue.serverTimestamp(),
        created_by: verifiedUid,
        note: `생산 완료 입고 (신규 생성)`
      });
    }

    // 오더 상태 변경
    transaction.update(orderRef, {
      status: 'COMPLETED',
      updated_at: FieldValue.serverTimestamp()
    });

    transaction.set(idempotencyRef, {
      processedAt: new Date().toISOString(),
      path: "/api/production/complete",
      method: "POST"
    });
  });
}
