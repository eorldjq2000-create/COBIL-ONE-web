import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getSerialLedgerDocRef, getLegacySerialDocRef } from '@/lib/inventory/serials/serialKey';

export interface ReturnSerialItem {
  item_id: string;
  serials?: string[];
  list_id?: string;
}

export interface ReturnMeta {
  returnId: string;
  shipmentId?: string;
  uid: string;
  reasonCode?: string;
}

export async function applyReturnSerialsInTx(
  transaction: any,
  db: any,
  company_code: string,
  items: ReturnSerialItem[],
  restock: boolean,
  meta: ReturnMeta
): Promise<void> {
  if (!Array.isArray(items) || items.length === 0) return;

  for (const item of items) {
    if (!item.serials || !Array.isArray(item.serials) || item.serials.length === 0) continue;

    for (const serial of item.serials) {
      const ledgerRef = getSerialLedgerDocRef(db, company_code, item.item_id, serial);
      const targetStatus = restock ? 'IN' : 'RETURNED';

      const event = {
        at: Timestamp.now(),
        action: 'RETURNED',
        ref: meta.returnId || meta.shipmentId || 'RETURN',
        by: meta.uid,
        memo: meta.reasonCode || undefined,
      };

      transaction.set(
        ledgerRef,
        {
          item_id: item.item_id,
          serial,
          status: targetStatus,
          updated_at: FieldValue.serverTimestamp(),
          history: FieldValue.arrayUnion(event),
        },
        { merge: true }
      );

      if (restock && item.list_id) {
        const legacyRef = getLegacySerialDocRef(db, company_code, item.list_id, item.item_id, serial);
        transaction.set(
          legacyRef,
          {
            serial_number: serial,
            status: 'IN',
            updated_at: FieldValue.serverTimestamp(),
            updated_by: meta.uid,
          },
          { merge: true }
        );
      }
    }
  }
}
