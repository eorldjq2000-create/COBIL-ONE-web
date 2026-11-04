import { FieldValue } from 'firebase-admin/firestore';
import { getSerialLedgerDocRef } from '@/lib/inventory/serials/serialKey';

export interface BackfillResult {
  totalScanned: number;
  created: number;
  skipped: number;
}

export async function runSerialBackfill(
  db: any,
  company_code: string,
  uid: string
): Promise<BackfillResult> {
  const listsSnap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('Lists')
    .get();

  let totalScanned = 0;
  let created = 0;
  let skipped = 0;

  for (const listDoc of listsSnap.docs) {
    const listId = listDoc.id;
    const itemsSnap = await listDoc.ref.collection('Items').get();

    for (const itemDoc of itemsSnap.docs) {
      const itemId = itemDoc.id;
      const serialsSnap = await itemDoc.ref.collection('Serials').get();

      if (serialsSnap.empty) continue;

      for (const sDoc of serialsSnap.docs) {
        totalScanned++;
        const sData = sDoc.data() || {};
        const serial = sData.serial_number || sDoc.id;
        const ledgerRef = getSerialLedgerDocRef(db, company_code, itemId, serial);

        const ledgerSnap = await ledgerRef.get();
        if (ledgerSnap.exists) {
          skipped++;
          continue;
        }

        const status = sData.status || 'IN';
        const created_at = sData.created_at || FieldValue.serverTimestamp();
        const createdBy = sData.created_by || uid;

        await ledgerRef.set({
          item_id: itemId,
          serial,
          status,
          warehouse_id: listId,
          list_id: listId,
          created_at,
          updated_at: FieldValue.serverTimestamp(),
          history: [
            {
              at: created_at,
              action: status === 'OUT' ? 'OUT' : 'RECEIVED',
              ref: listId,
              by: createdBy,
              memo: '백필 마이그레이션',
            },
          ],
        });
        created++;
      }
    }
  }

  return { totalScanned, created, skipped };
}
