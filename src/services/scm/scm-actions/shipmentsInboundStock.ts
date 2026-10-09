import { FieldValue } from 'firebase-admin/firestore';
import { createStockTxBuffer, applyStockChangeInTx, type StockTxBuffer } from '@/lib/inventory/applyStockChange';

export interface WhStockTarget {
  ref: any;
  exists: boolean;
  prevQty: number;
  snapDoc?: any;
}

export interface InboundStockParams {
  transaction: any;
  companyRef: any;
  whStock: WhStockTarget;
  itemId: string;
  itemName: string;
  goodQty: number;
  poUnitPrice: number | null;
  whId: string;
  company_code: string;
  uid: string;
  poId: string;
  branchUid?: string;
  buffer?: StockTxBuffer;
  lotPlan?: any; lotCtx?: any; lotPurpose?: any;
}

/**
 * 입고 검수(INBOUND_CHECK) 트랜잭션 내 품목 재고 및 거래 로그 갱신
 */
export function applyInboundStockInTx(params: InboundStockParams): void {
  const {
    transaction, companyRef, whStock, itemId, itemName, goodQty,
    poUnitPrice, whId, company_code, uid, poId, branchUid, buffer: txBuffer,
    lotPlan, lotCtx, lotPurpose,
  } = params;

  if (goodQty <= 0) return;

  const buffer = txBuffer || createStockTxBuffer();
  const itRef = companyRef.collection('Inventory_Transactions').doc();

  if (whStock.exists) {
    const snapData = (typeof whStock.snapDoc?.data === 'function' ? whStock.snapDoc.data() : whStock.snapDoc?.data) || {};
    const rawSafety = snapData.safety_stock ?? snapData.safety;
    const safety = typeof rawSafety === 'number' && Number.isFinite(rawSafety)
      ? rawSafety
      : rawSafety != null && !isNaN(Number(rawSafety))
        ? Number(rawSafety)
        : undefined;

    applyStockChangeInTx(transaction, buffer, {
      itemRef: whStock.ref,
      item: { safety_stock: safety, moving_average_cost: snapData.moving_average_cost, item_name: itemName, lot_tracked: snapData.lot_tracked, is_food: snapData.is_food, lot_assigned_qty: snapData.lot_assigned_qty, lot_counter_mismatch: snapData.lot_counter_mismatch },
      prevQty: whStock.prevQty,
      nextQty: whStock.prevQty + goodQty,
      lotPlan, lotCtx, lotPurpose,
      inbound: { qty: goodQty, unitCost: poUnitPrice },
      itemExtra: { updated_at: FieldValue.serverTimestamp() },
      itRef,
      itDoc: {
        company_code, item_id: itemId, item_name: itemName, list_id: whId, type: 'IN',
        quantity: goodQty, previous_quantity: whStock.prevQty, new_quantity: whStock.prevQty + goodQty,
        created_at: FieldValue.serverTimestamp(), created_by: uid, memo: `입고 검수 합격 입고 (${poId})`,
        ...(branchUid ? { branch_uid: branchUid } : {}),
      },
    });
  } else {
    applyStockChangeInTx(transaction, buffer, {
      mode: 'create',
      itemRef: whStock.ref,
      item: { item_name: itemName },
      prevQty: 0,
      nextQty: goodQty,
      inbound: { qty: goodQty, unitCost: poUnitPrice },
      itemExtra: {
        sku_code: itemId, item_name: itemName, company_code, warehouse_id: whId,
        created_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(),
      },
      itRef,
      itDoc: {
        company_code, item_id: itemId, item_name: itemName, list_id: whId, type: 'IN',
        quantity: goodQty, previous_quantity: 0, new_quantity: goodQty,
        created_at: FieldValue.serverTimestamp(), created_by: uid, memo: `입고 검수 합격 입고 (${poId})`,
        ...(branchUid ? { branch_uid: branchUid } : {}),
      },
    });
  }
}
