import { FieldValue } from 'firebase-admin/firestore';

export interface LotHoldItemRefInfo {
  inventory_item_id?: string | null;
  inventory_list_id?: string | null;
  [key: string]: unknown;
}

export function getItemRefFromLot(
  companyRef: FirebaseFirestore.DocumentReference,
  lotData: LotHoldItemRefInfo | null | undefined
): FirebaseFirestore.DocumentReference | null {
  const itemId = typeof lotData?.inventory_item_id === 'string' ? lotData.inventory_item_id.trim() : '';
  const listId = typeof lotData?.inventory_list_id === 'string' ? lotData.inventory_list_id.trim() : '';
  if (!itemId || !listId) {
    return null;
  }
  return companyRef.collection('Lists').doc(listId).collection('Items').doc(itemId);
}

export function adjustQcHoldInTx(
  tx: FirebaseFirestore.Transaction,
  itemRef: FirebaseFirestore.DocumentReference | null | undefined,
  delta: number,
  currentHold = 0
): number {
  if (!itemRef || !delta || isNaN(delta)) {
    return 0;
  }
  let effectiveDelta = delta;
  if (delta < 0) {
    const maxDecrement = Math.max(0, currentHold);
    effectiveDelta = -Math.min(maxDecrement, Math.abs(delta));
  }
  if (effectiveDelta === 0) {
    return 0;
  }
  tx.set(
    itemRef,
    {
      qc_hold_qty: FieldValue.increment(effectiveDelta),
      updated_at: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
  return effectiveDelta;
}
