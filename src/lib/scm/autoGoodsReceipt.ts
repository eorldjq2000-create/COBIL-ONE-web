/**
 * COBIL-ONE SCM - Auto Goods Receipt Engine (택배 완료 시 자동 입고)
 * Automatically converts purchase orders to 'RECEIVED' status and increments stock upon delivery completion.
 */
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';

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
  status: 'RECEIVED' | 'IN_TRANSIT' | 'PENDING' | 'FAILED';
  addedQuantity: number;
  receiptTimestamp: string;
  summary: string;
  isInventoryUpdated: boolean;
  alreadyReceived?: boolean;
}

export function processAutoGoodsReceipt(input: AutoGoodsReceiptInput): AutoGoodsReceiptResult {
  const { purchaseOrderId, itemName, orderQuantity, warehouseId, deliveryLevel } = input;
  const isCompleted = deliveryLevel >= 4; // 배달완료 (Level 4)

  const timestamp = new Date().toISOString();
  const receiptId = `GR-${Date.now()}`;

  if (!isCompleted) {
    return {
      receiptId, purchaseOrderId, status: 'IN_TRANSIT', addedQuantity: 0,
      receiptTimestamp: timestamp, summary: `[배송 중] 발주건 ${purchaseOrderId} (${itemName}) 배달 진행 중입니다.`,
      isInventoryUpdated: false,
    };
  }

  return {
    receiptId, purchaseOrderId, status: 'RECEIVED', addedQuantity: orderQuantity,
    receiptTimestamp: timestamp, summary: `[자동 입고 완료] 발주건 ${purchaseOrderId} (${itemName} ${orderQuantity}개) 창고[${warehouseId}] 자동 입고 및 재고 반영 완료`,
    isInventoryUpdated: true,
  };
}

/**
 * Execute automatic goods receipt writing to Firestore (PO status -> RECEIVED & Item quantity increment)
 * Implements strict idempotency and anti-phantom item guards.
 */
export async function executeAutoGoodsReceipt(
  company_code: string,
  input: AutoGoodsReceiptInput
): Promise<AutoGoodsReceiptResult> {
  const result = processAutoGoodsReceipt(input);
  if (!result.isInventoryUpdated || !company_code || !input.purchaseOrderId) {
    return result;
  }

  try {
    const { getAdminDb } = await import('@/lib/firebase-admin');
    const { FieldValue } = await import('firebase-admin/firestore');
    const adminDb = getAdminDb();

    const poRef = adminDb.doc(`Companies/${company_code}/PurchaseOrders/${input.purchaseOrderId}`);
    const poItemRef = adminDb.doc(`Companies/${company_code}/PurchaseOrders/${input.purchaseOrderId}/Items/${input.itemId}`);
    const inboundRef = adminDb.collection(`Companies/${company_code}/InboundTransactions`).doc();

    const hasWarehouse = Boolean(input.warehouseId && input.warehouseId.trim());
    const itemRef = hasWarehouse
      ? adminDb.doc(`Companies/${company_code}/Lists/${input.warehouseId}/Items/${input.itemId}`)
      : null;

    let wasAlreadyReceived = false;

    await adminDb.runTransaction(async (transaction) => {
      const buffer = createStockTxBuffer();

      // 1. 발주 문서 읽기
      const poDoc = await transaction.get(poRef);
      if (!poDoc.exists) {
        throw new Error('PO_NOT_FOUND');
      }
      const poData = poDoc.data() || {};

      // 멱등성 검사: 이미 입고 처리된 발주·품목(수령 표시)인 경우 무작업 반환
      const isPoReceived = poData.status === 'RECEIVED' || poData.auto_received === true || poData.is_received === true;
      const isItemReceived = Boolean(poData.received_items && poData.received_items[input.itemId]);

      if (isPoReceived || isItemReceived) {
        wasAlreadyReceived = true;
        return; // 쓰기 없이 조기 종료
      }

      // 2. 품목 문서 읽기 (신규 유령 품목 생성 방지: 없으면 실패)
      let warehouseItemSnap: any = null;
      if (itemRef) {
        warehouseItemSnap = await transaction.get(itemRef);
        if (!warehouseItemSnap.exists) {
          throw new Error('ITEM_NOT_FOUND');
        }
      }

      // 3. 발주 품목 단가 읽기 (쓰기 전에 get: 없으면 null)
      const poItemSnap = await transaction.get(poItemRef);
      let poUnitPrice: number | null = null;
      if (poItemSnap.exists) {
        const poItemData: any = (typeof poItemSnap.data === 'function' ? poItemSnap.data() : poItemSnap.data) || {};
        const rawPrice = poItemData.price ?? poItemData.unit_price;
        if (typeof rawPrice === 'number' && Number.isFinite(rawPrice)) {
          poUnitPrice = rawPrice;
        }
      }

      // 4. 발주 문서 수령 표시 및 수령 시각 기록
      transaction.set(poRef, {
        status: 'RECEIVED',
        auto_received: true,
        is_received: true,
        received_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
        received_items: {
          ...(poData.received_items || {}),
          [input.itemId]: true,
        },
      }, { merge: true });

      // 5. 물리 재고 수량 갱신 및 재고 이력 기록
      if (itemRef && warehouseItemSnap) {
        const whData: any = (typeof warehouseItemSnap.data === 'function' ? warehouseItemSnap.data() : warehouseItemSnap.data) || {};
        const prevQty = Number(whData.quantity || 0);
        const newQty = prevQty + input.orderQuantity;
        const itRef = adminDb.collection(`Companies/${company_code}/Inventory_Transactions`).doc();

        applyStockChangeInTx(transaction, buffer, {
          itemRef,
          item: whData,
          prevQty,
          nextQty: newQty,
          fallbackName: input.itemName || whData.item_name || '',
          inbound: { qty: input.orderQuantity, unitCost: poUnitPrice },
          itemExtra: { updated_at: FieldValue.serverTimestamp() },
          itRef,
          itDoc: {
            company_code, item_id: input.itemId, item_name: input.itemName || whData.item_name || '',
            list_id: input.warehouseId, type: 'IN', sub_type: '택배자동입고', quantity: input.orderQuantity,
            previous_quantity: prevQty, new_quantity: newQty, memo: '택배 자동입고',
            source_po_id: input.purchaseOrderId, courier_code: input.courierCode, invoice_no: input.invoiceNo,
            created_at: FieldValue.serverTimestamp(), created_by: 'SYSTEM_AUTO_RECEIPT',
          },
        });
      }

      // 6. 입고 트랜잭션 기록
      transaction.set(inboundRef, {
        item_id: input.itemId,
        item_name: input.itemName,
        qty: input.orderQuantity,
        type: 'AUTO_GOODS_RECEIPT',
        source_po_id: input.purchaseOrderId,
        courier_code: input.courierCode,
        invoice_no: input.invoiceNo,
        created_at: FieldValue.serverTimestamp(),
      });
    });

    if (wasAlreadyReceived) {
      return {
        receiptId: '', purchaseOrderId: input.purchaseOrderId, status: 'RECEIVED', addedQuantity: 0,
        receiptTimestamp: new Date().toISOString(), summary: `[이미 입고 처리됨] 발주건 ${input.purchaseOrderId} 는 이미 입고 처리되었습니다.`,
        isInventoryUpdated: false, alreadyReceived: true,
      };
    }

    return result;
  } catch (err: any) {
    console.error(`[Auto Goods Receipt Error] Failed to process auto receipt for PO #${input.purchaseOrderId}:`, err);
    return {
      receiptId: '', purchaseOrderId: input.purchaseOrderId, status: 'FAILED', addedQuantity: 0,
      receiptTimestamp: new Date().toISOString(), summary: `[입고 실패] ${err.message || '서버 오류'}`,
      isInventoryUpdated: false, alreadyReceived: false,
    };
  }
}
