import { stockChangeFor } from '@/lib/inventory/stockChangeFor';
import { createSalesReturnError } from './returnAmounts';

export interface RestockUpdateEntry {
  ref: any;
  currentQty: number;
  totalAddQty: number;
  item?: Record<string, unknown>;
  chg?: ReturnType<typeof stockChangeFor>;
}

export interface InvTxEntry {
  itemId: string;
  itemName: string;
  listId: string;
  addQty: number;
  path: string;
}

export async function collectRestockUpdates(
  tx: any,
  db: any,
  company_code: string,
  ship: any,
  payloadItems: any[]
): Promise<{
  whDocUpdates: Map<string, RestockUpdateEntry>;
  invTransactions: InvTxEntry[];
}> {
  const invTransactions: InvTxEntry[] = [];
  const whDocUpdates = new Map<string, RestockUpdateEntry>();

  for (const reqIt of payloadItems) {
    const sIt = (ship.items || []).find((it: any) => String(it.item_id) === String(reqIt.item_id));
    if (!sIt?.inventory_item_id) throw createSalesReturnError('RESTOCK_TARGET_MISSING', 409, 'RESTOCK_TARGET_MISSING');
    const listId = sIt.inventory_list_id || ship.warehouse_id;
    const whItemRef = db.collection('Companies').doc(company_code).collection('Lists').doc(listId).collection('Items').doc(sIt.inventory_item_id);
    const path = whItemRef.path;
    let entry = whDocUpdates.get(path);
    if (!entry) {
      const whSnap = await tx.get(whItemRef);
      if (!whSnap.exists) throw createSalesReturnError('RESTOCK_TARGET_MISSING', 409, 'RESTOCK_TARGET_MISSING');
      entry = { ref: whItemRef, currentQty: Number(whSnap.data()?.quantity || 0), totalAddQty: 0, item: whSnap.data() };
      whDocUpdates.set(path, entry);
    }
    entry.totalAddQty += reqIt.qty;
    invTransactions.push({ itemId: sIt.inventory_item_id, itemName: sIt.item_name || sIt.item_id, listId, addQty: reqIt.qty, path });
  }

  return { whDocUpdates, invTransactions };
}

export function computeNewOrderItems(orderItems: any[], payloadItems: any[]): any[] {
  for (const reqIt of payloadItems) {
    const matchCount = orderItems.filter((oi: any) => String(reqIt.item_id) === String(oi.item_id || oi.docId)).length;
    if (matchCount !== 1) throw createSalesReturnError('반품 품목과 일치하는 수주 품목이 정확히 1개가 아닙니다.', 409, 'ORDER_ITEM_MISMATCH');
  }
  return orderItems.map((oi: any) => {
    const req = payloadItems.find((r: any) => String(r.item_id) === String(oi.item_id || oi.docId));
    if (!req) return oi;
    const shipped = Number(oi.shipped_qty || 0), total = Number(oi.quantity ?? oi.qty ?? 0);
    if (shipped < req.qty) throw createSalesReturnError('수주 출하량 하한 위반', 409, 'ORDER_SHIPPED_QTY_UNDERFLOW');
    const newShipped = shipped - req.qty;
    if (newShipped < 0 || newShipped > total) throw createSalesReturnError('수주 출하량 범위 위반', 409, 'INVALID_SHIPPED_QTY');
    return { ...oi, shipped_qty: newShipped, remaining_qty: total - newShipped };
  });
}
