import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { isSerialItem, computeWarrantyUntil } from '@/lib/inventory/serials/isSerialItem';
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

export async function validateAndApplyShipmentSerialsInTx(
  transaction: any,
  db: any,
  company_code: string,
  warehouseId: string,
  lines: any[],
  meta: ShipmentMeta
): Promise<void> {
  if (!Array.isArray(lines) || lines.length === 0) return;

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

    if (!isSerialItem(itemData)) {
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

      const warrantyUntil = computeWarrantyUntil(
        new Date(),
        itemData?.warranty_months ?? itemData?.warranty_period
      );

      const event = {
        at: Timestamp.now(),
        action: 'SHIPPED',
        ref: meta.shipmentNo || meta.shipmentId,
        by: meta.uid,
      };

      transaction.set(
        ledgerRef,
        {
          item_id: itemId,
          serial,
          status: 'SHIPPED',
          warehouse_id: warehouseId,
          list_id: warehouseId,
          client_id: meta.clientId || null,
          client_name: meta.clientName || null,
          shipment_id: meta.shipmentId,
          warranty_until: warrantyUntil,
          updated_at: FieldValue.serverTimestamp(),
          history: FieldValue.arrayUnion(event),
        },
        { merge: true }
      );

      transaction.update(legacyRef, {
        status: 'OUT',
        updated_at: FieldValue.serverTimestamp(),
        updated_by: meta.uid,
      });
    }
  }
}
