import { FieldValue, Timestamp } from 'firebase-admin/firestore';

export class ShipmentSerialError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 409) {
    super(message);
    this.name = 'ShipmentSerialError';
    this.code = code;
    this.status = status;
  }
}

export interface ShipmentMeta {
  shipmentId: string;
  shipmentNo: string;
  clientId?: string;
  clientName?: string;
  uid: string;
}

export interface ShipmentSerialPlan {
  ledgerRef: any;
  legacyRef: any;
  ledgerData: any;
  legacyData: any;
  itemId: string;
  serial: string;
  warehouseId: string;
  meta: ShipmentMeta;
  warrantyUntil: string | null;
}

export function applyShipmentSerialsInTx(
  transaction: any,
  plans: ShipmentSerialPlan[]
): void {
  if (!Array.isArray(plans) || plans.length === 0) return;

  for (const plan of plans) {
    const event = {
      at: Timestamp.now(),
      action: 'SHIPPED',
      ref: plan.meta.shipmentNo || plan.meta.shipmentId,
      by: plan.meta.uid,
    };

    transaction.set(
      plan.ledgerRef,
      {
        item_id: plan.itemId,
        serial: plan.serial,
        status: 'SHIPPED',
        warehouse_id: plan.warehouseId,
        list_id: plan.warehouseId,
        client_id: plan.meta.clientId || null,
        client_name: plan.meta.clientName || null,
        shipment_id: plan.meta.shipmentId,
        warranty_until: plan.warrantyUntil,
        updated_at: FieldValue.serverTimestamp(),
        history: FieldValue.arrayUnion(event),
      },
      { merge: true }
    );

    transaction.update(plan.legacyRef, {
      status: 'OUT',
      updated_at: FieldValue.serverTimestamp(),
      updated_by: plan.meta.uid,
    });
  }
}
