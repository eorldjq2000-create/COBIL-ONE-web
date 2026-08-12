/**
 * COBIL-ONE SCM - Auto Goods Receipt Engine (택배 완료 시 자동 입고)
 * Automatically converts purchase orders to 'RECEIVED' status and increments stock upon delivery completion.
 */

export interface AutoGoodsReceiptInput {
  purchaseOrderId: string;
  itemId: string;
  itemName: string;
  orderQuantity: number;
  warehouseId: string;
  courierCode: string;
  invoiceNo: string;
  deliveryLevel: number; // 4 = 배달완료
}

export interface AutoGoodsReceiptResult {
  receiptId: string;
  purchaseOrderId: string;
  status: 'RECEIVED' | 'IN_TRANSIT' | 'PENDING';
  addedQuantity: number;
  receiptTimestamp: string;
  summary: string;
  isInventoryUpdated: boolean;
}

export function processAutoGoodsReceipt(input: AutoGoodsReceiptInput): AutoGoodsReceiptResult {
  const { purchaseOrderId, itemId, itemName, orderQuantity, warehouseId, deliveryLevel } = input;
  const isCompleted = deliveryLevel >= 4; // 배달완료 (Level 4)

  const timestamp = new Date().toISOString();
  const receiptId = `GR-${Date.now()}`;

  if (!isCompleted) {
    return {
      receiptId,
      purchaseOrderId,
      status: 'IN_TRANSIT',
      addedQuantity: 0,
      receiptTimestamp: timestamp,
      summary: `[배송 중] 발주건 ${purchaseOrderId} (${itemName}) 배달 진행 중입니다.`,
      isInventoryUpdated: false,
    };
  }

  return {
    receiptId,
    purchaseOrderId,
    status: 'RECEIVED',
    addedQuantity: orderQuantity,
    receiptTimestamp: timestamp,
    summary: `[자동 입고 완료] 발주건 ${purchaseOrderId} (${itemName} ${orderQuantity}개) 창고[${warehouseId}] 자동 입고 및 재고 반영 완료`,
    isInventoryUpdated: true,
  };
}

/**
 * Execute automatic goods receipt writing to Firestore (PO status -> RECEIVED & Item quantity increment)
 */
export async function executeAutoGoodsReceipt(company_code: string, input: AutoGoodsReceiptInput): Promise<AutoGoodsReceiptResult> {
  const result = processAutoGoodsReceipt(input);
  if (!result.isInventoryUpdated || !company_code || !input.purchaseOrderId) {
    return result;
  }

  try {
    const { getAdminDb } = await import('@/lib/firebase-admin');
    const { FieldValue } = await import('firebase-admin/firestore');
    const adminDb = getAdminDb();

    const poRef = adminDb.doc(`Companies/${company_code}/PurchaseOrders/${input.purchaseOrderId}`);
    const masterItemRef = adminDb.doc(`Companies/${company_code}/Master_Items/${input.itemId}`);
    const inboundRef = adminDb.collection(`Companies/${company_code}/InboundTransactions`).doc();

    const hasWarehouse = Boolean(input.warehouseId && input.warehouseId.trim());
    const itemRef = hasWarehouse
      ? adminDb.doc(`Companies/${company_code}/Lists/${input.warehouseId}/Items/${input.itemId}`)
      : null;

    await adminDb.runTransaction(async (transaction) => {
      transaction.set(poRef, {
        status: 'RECEIVED',
        auto_received: true,
        received_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });

      // 1. Items 물리 재고 수량 증분 (warehouseId가 있는 경우에만 실행)
      if (itemRef) {
        transaction.set(itemRef, {
          quantity: FieldValue.increment(input.orderQuantity),
          updated_at: FieldValue.serverTimestamp(),
        }, { merge: true });
      }

      // 2. Master_Items 가용/물리 재고 동기화 증분
      transaction.set(masterItemRef, {
        quantity: FieldValue.increment(input.orderQuantity),
        available_stock: FieldValue.increment(input.orderQuantity),
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });

      transaction.set(inboundRef, {
        item_id: input.itemId,
        item_name: input.itemName,
        qty: input.orderQuantity,
        type: "AUTO_GOODS_RECEIPT",
        source_po_id: input.purchaseOrderId,
        courier_code: input.courierCode,
        invoice_no: input.invoiceNo,
        created_at: FieldValue.serverTimestamp(),
      });
    });

    console.log(`[Auto Goods Receipt] Order #${input.purchaseOrderId} auto-received. Item #${input.itemId} quantity +${input.orderQuantity}`);
  } catch (err) {
    console.error(`[Auto Goods Receipt Error] Failed to process auto receipt for PO #${input.purchaseOrderId}:`, err);
  }

  return result;
}
