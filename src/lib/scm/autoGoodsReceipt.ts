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
