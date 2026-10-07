import { FieldValue } from 'firebase-admin/firestore';
import { buildStockChange } from '@/lib/inventory/stockChange';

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
}

/**
 * 입고 검수(INBOUND_CHECK) 트랜잭션 내 품목 재고 및 거래 로그 갱신
 */
export function applyInboundStockInTx(params: InboundStockParams): void {
  const {
    transaction,
    companyRef,
    whStock,
    itemId,
    itemName,
    goodQty,
    poUnitPrice,
    whId,
    company_code,
    uid,
    poId,
    branchUid,
  } = params;

  if (goodQty <= 0) return;

  const newQty = whStock.prevQty + goodQty;

  if (whStock.exists) {
    const snapData =
      (typeof whStock.snapDoc?.data === 'function'
        ? whStock.snapDoc.data()
        : whStock.snapDoc?.data) || {};

    const rawSafety = snapData.safety_stock ?? snapData.safety;
    const safety =
      typeof rawSafety === 'number' && Number.isFinite(rawSafety)
        ? rawSafety
        : rawSafety != null && !isNaN(Number(rawSafety))
          ? Number(rawSafety)
          : undefined;
    const prevAvg = snapData.moving_average_cost;

    const stockChange = buildStockChange({
      prevQty: whStock.prevQty,
      newQty,
      safety,
      prevAvg,
      itemName,
      inbound: {
        qty: goodQty,
        unitCost: poUnitPrice,
      },
    });

    transaction.update(whStock.ref, {
      quantity: newQty,
      updated_at: FieldValue.serverTimestamp(),
      ...stockChange.itemPatch,
    });

    transaction.set(companyRef.collection('Inventory_Transactions').doc(), {
      company_code,
      item_id: itemId,
      item_name: itemName,
      list_id: whId,
      type: 'IN',
      quantity: goodQty,
      previous_quantity: whStock.prevQty,
      new_quantity: newQty,
      created_at: FieldValue.serverTimestamp(),
      created_by: uid,
      memo: `입고 검수 합격 입고 (${poId})`,
      ...stockChange.txPatch,
      ...(branchUid ? { branch_uid: branchUid } : {}),
    });
  } else {
    const stockChange = buildStockChange({
      prevQty: 0,
      newQty: goodQty,
      safety: undefined,
      prevAvg: undefined,
      itemName,
      inbound: {
        qty: goodQty,
        unitCost: poUnitPrice,
      },
    });

    const hasUnitPrice =
      typeof poUnitPrice === 'number' && Number.isFinite(poUnitPrice);

    transaction.set(whStock.ref, {
      sku_code: itemId,
      item_name: itemName,
      company_code,
      warehouse_id: whId,
      quantity: goodQty,
      status: stockChange.itemPatch.status,
      ...(hasUnitPrice ? { moving_average_cost: poUnitPrice } : {}),
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    transaction.set(companyRef.collection('Inventory_Transactions').doc(), {
      company_code,
      item_id: itemId,
      item_name: itemName,
      list_id: whId,
      type: 'IN',
      quantity: goodQty,
      previous_quantity: 0,
      new_quantity: goodQty,
      created_at: FieldValue.serverTimestamp(),
      created_by: uid,
      memo: `입고 검수 합격 입고 (${poId})`,
      ...stockChange.txPatch,
      ...(branchUid ? { branch_uid: branchUid } : {}),
    });
  }
}
