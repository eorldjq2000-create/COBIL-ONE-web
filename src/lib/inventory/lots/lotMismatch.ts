import { FieldValue } from 'firebase-admin/firestore';
import { readLotGuardCtxInTx } from './lotGuardCtx';

export interface LotMismatchContext {
  db: any;
  cc?: string;
  company_code?: string;
  listId?: string;
  warehouseId?: string;
  itemId: string;
}

/**
 * 카운터 불일치를 감지했을 때 별도 1트랜잭션에서 다시 읽어 여전히 불일치일 때만
 * lot_counter_mismatch: true 를 기록한다. (이미 true 이거나 다시 읽었을 때 일치하면 쓰기 0회)
 */
export async function markLotMismatchInTx(
  db: any,
  cc: string,
  listId: string,
  itemId: string
): Promise<boolean> {
  let marked = false;
  await db.runTransaction(async (tx: any) => {
    const itemRef = db
      .collection('Companies')
      .doc(cc)
      .collection('Lists')
      .doc(listId)
      .collection('Items')
      .doc(itemId);

    const itemSnap = await tx.get(itemRef);
    if (!itemSnap || (typeof itemSnap.exists === 'boolean' && !itemSnap.exists)) {
      return;
    }
    const itemData = typeof itemSnap.data === 'function' ? itemSnap.data() : itemSnap.data;
    if (!itemData) return;

    // 이미 true 면 쓰기 0
    if (itemData.lot_counter_mismatch === true) {
      return;
    }

    const { lots } = await readLotGuardCtxInTx(tx, db, cc, listId, itemId);
    let sigma = 0;
    for (const l of lots) {
      if (l.lot_scheme === 'V2') {
        sigma += (l.lot_remaining_qty ?? 0);
      }
    }
    const assignedQty = itemData.lot_assigned_qty ?? 0;

    // 다시 읽었더니 일치하면 쓰기 0
    if (sigma === assignedQty) {
      return;
    }

    // 여전히 불일치이면 true 기록 1회
    tx.update(itemRef, {
      lot_counter_mismatch: true,
      lot_mismatch_detected_at: FieldValue.serverTimestamp(),
    });
    marked = true;
  });
  return marked;
}

/**
 * fn 이 LOT_COUNTER_MISMATCH 를 던지면 markLotMismatchInTx 후 같은 오류를 다시 던지는 래퍼.
 */
export async function withLotMismatchMark<T>(
  fn: () => Promise<T>,
  ctx: LotMismatchContext
): Promise<T> {
  try {
    return await fn();
  } catch (err: any) {
    const isMismatch = err?.code === 'LOT_COUNTER_MISMATCH' || (err instanceof Error && err.message === 'LOT_COUNTER_MISMATCH');
    if (isMismatch) {
      const cc = ctx.cc || ctx.company_code || '';
      const listId = ctx.listId || ctx.warehouseId || '';
      if (ctx.db && cc && listId && ctx.itemId) {
        try {
          await markLotMismatchInTx(ctx.db, cc, listId, ctx.itemId);
        } catch (markErr) {
          console.error('[withLotMismatchMark] Failed to mark mismatch:', markErr);
        }
      }
    }
    throw err;
  }
}
