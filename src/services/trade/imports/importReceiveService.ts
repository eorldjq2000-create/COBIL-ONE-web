import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { ImportShipment } from '@/lib/trade/imports/types';
import { assertValidImportTransition } from '@/lib/trade/imports/statusTransition';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { toKstDateString } from '@/lib/kst';

export interface ReceiveImportOptions {
  received_date?: string;
  warehouse_id?: string;
  memo?: string;
}

export async function receiveImportShipment(
  company_code: string,
  id: string,
  uid: string,
  options: ReceiveImportOptions = {}
): Promise<ImportShipment> {
  const db = getFirestore();
  const companyRef = db.collection('Companies').doc(company_code);
  const shipmentRef = companyRef.collection('ImportShipments').doc(id);

  const receivedDate = options.received_date || toKstDateString();

  return await db.runTransaction(async (transaction) => {
    const shipmentSnap = await transaction.get(shipmentRef);
    if (!shipmentSnap.exists) {
      throw new Error('수입 건을 찾을 수 없습니다.');
    }

    const shipment = shipmentSnap.data() as ImportShipment;
    assertValidImportTransition(shipment.status, 'RECEIVED');

    const stockBuffer = createStockTxBuffer();

    for (const line of shipment.lines) {
      const itemRef = companyRef.collection('Items').doc(line.item_id);
      const itemSnap = await transaction.get(itemRef);
      const exists = itemSnap.exists;
      const itemData = exists ? itemSnap.data() : { quantity: 0, moving_average_cost: 0 };
      const prevQty = Number(itemData?.quantity || 0);

      const unitCost =
        typeof line.landed_unit_cost_krw === 'number' && line.landed_unit_cost_krw > 0
          ? line.landed_unit_cost_krw
          : line.qty > 0 && typeof line.goods_amount_krw === 'number'
            ? Math.round(line.goods_amount_krw / line.qty)
            : 0;

      applyStockChangeInTx(transaction, stockBuffer, {
        itemRef,
        item: itemData,
        prevQty,
        qtyDelta: line.qty,
        mode: exists ? 'update' : 'create',
        inbound: {
          qty: line.qty,
          unitCost,
        },
        fallbackName: line.item_name,
        actor: { uid, role: 'system' },
      });

      const txRef = companyRef.collection('InventoryTransactions').doc();
      transaction.set(txRef, {
        item_id: line.item_id,
        item_name: line.item_name,
        type: 'INBOUND',
        quantity: line.qty,
        unit_cost: unitCost,
        total_cost: unitCost * line.qty,
        source: 'IMPORT',
        source_doc_id: shipment.id,
        shipment_no: shipment.shipment_no,
        date: receivedDate,
        warehouse_id: options.warehouse_id || null,
        memo: options.memo || `[수입입고] ${shipment.shipment_no}`,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });
    }

    const updates: Record<string, any> = {
      status: 'RECEIVED',
      received_at: receivedDate,
      updated_at: FieldValue.serverTimestamp(),
    };

    transaction.update(shipmentRef, updates);
    return { ...shipment, ...updates };
  });
}
