import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { isSerialItemInTx, computeWarrantyUntil } from '@/lib/inventory/serials/isSerialItem';
import { getSerialLedgerDocRef, getLegacySerialDocRef } from '@/lib/inventory/serials/serialKey';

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

/**
 * Phase 1: Reads & Validations ONLY (No writes allowed here)
 */
export async function validateShipmentSerialsInTx(
  transaction: any,
  db: any,
  company_code: string,
  warehouseId: string,
  lines: any[],
  meta: ShipmentMeta
): Promise<ShipmentSerialPlan[]> {
  if (!Array.isArray(lines) || lines.length === 0) return [];

  const plans: ShipmentSerialPlan[] = [];

  for (const line of lines) {
    const itemId = line.item_id || line.itemId || line.item_key;
    if (!itemId) continue;

    const itemRef = db
      .collection('Companies')
      .doc(company_code)
      .collection('Lists')
      .doc(warehouseId)
      .collection('Items')
      .doc(itemId);

    const itemSnap = await transaction.get(itemRef);
    const itemData = itemSnap.exists ? itemSnap.data() : null;

    const isManaged = await isSerialItemInTx(transaction, itemRef, itemData);
    if (!isManaged) {
      continue;
    }

    const serials: string[] = Array.isArray(line.serials)
      ? line.serials
      : Array.isArray(line.serial_numbers)
      ? line.serial_numbers
      : [];

    const expectedQty = Number(line.quantity || line.qty || 0);

    if (serials.length === 0 || serials.length !== expectedQty) {
      throw new ShipmentSerialError(
        'SERIALS_REQUIRED',
        '시리얼 관리 품목은 시리얼 목록이 필수입니다.',
        409
      );
    }

    const uniqueSerials = new Set(serials);
    if (uniqueSerials.size !== serials.length) {
      throw new ShipmentSerialError(
        'SERIAL_DUPLICATE',
        '중복된 시리얼 번호가 입력되었습니다.',
        400
      );
    }

    for (const serial of serials) {
      const ledgerRef = getSerialLedgerDocRef(db, company_code, itemId, serial);
      const legacyRef = getLegacySerialDocRef(db, company_code, warehouseId, itemId, serial);

      const [ledgerSnap, legacySnap] = await Promise.all([
        transaction.get(ledgerRef),
        transaction.get(legacyRef),
      ]);

      const ledgerExists = Boolean(ledgerSnap && ledgerSnap.exists);
      const legacyExists = Boolean(legacySnap && legacySnap.exists);

      const ledgerData = ledgerExists ? ledgerSnap.data() : null;
      const legacyData = legacyExists ? legacySnap.data() : null;

      const status = ledgerData?.status || legacyData?.status;
      const exists = ledgerExists || legacyExists;

      if (!exists || status !== 'IN') {
        throw new ShipmentSerialError(
          'SERIAL_NOT_IN_STOCK',
          `시리얼 ${serial}은(는) 출고 가능한 재고가 아닙니다.`,
          409
        );
      }

      // Check warehouse mismatch:
      // If ledger record has warehouse_id or list_id recorded, it must match the shipment warehouseId.
      const serialWarehouse = ledgerData?.warehouse_id || ledgerData?.list_id || legacyData?.warehouse_id || legacyData?.list_id;
      if (serialWarehouse && serialWarehouse !== warehouseId) {
        throw new ShipmentSerialError(
          'SERIAL_WAREHOUSE_MISMATCH',
          `시리얼 ${serial}은(는) 출고 창고(${warehouseId})의 재고가 아닙니다. (현재 창고: ${serialWarehouse})`,
          409
        );
      }

      const warrantyUntil = computeWarrantyUntil(
        new Date(),
        itemData?.warranty_months ?? itemData?.warranty_period
      );

      plans.push({
        ledgerRef,
        legacyRef,
        ledgerData,
        legacyData,
        itemId,
        serial,
        warehouseId,
        meta,
        warrantyUntil,
      });
    }
  }

  return plans;
}

/**
 * Phase 2: Writes ONLY (No reads allowed here)
 */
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

/**
 * Backward compatibility wrapper
 */
export async function validateAndApplyShipmentSerialsInTx(
  transaction: any,
  db: any,
  company_code: string,
  warehouseId: string,
  lines: any[],
  meta: ShipmentMeta
): Promise<void> {
  const plans = await validateShipmentSerialsInTx(
    transaction,
    db,
    company_code,
    warehouseId,
    lines,
    meta
  );
  applyShipmentSerialsInTx(transaction, plans);
}
