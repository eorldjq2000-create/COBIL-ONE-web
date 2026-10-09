/**
 * lotPolicy.ts
 * LOT 미지정 비율 정책 ('WARN' | 'BLOCK') 및 경고 기준 % (LOT-13 / §11 L2)
 */

import { isLotItem } from './lots/lotGuard';

export type LotPolicy = 'WARN' | 'BLOCK';

export const DEFAULT_LOT_POLICY: LotPolicy = 'WARN';
export const DEFAULT_LOT_WARN_PCT = 10;

export interface LotPolicyConfig {
  policy: LotPolicy;
  warn_pct: number;
}

export function isValidLotPolicy(value: unknown): value is LotPolicy {
  return value === 'WARN' || value === 'BLOCK';
}

export async function getLotPolicy(db: any, cc: string): Promise<LotPolicyConfig> {
  if (!db || !cc) {
    return { policy: DEFAULT_LOT_POLICY, warn_pct: DEFAULT_LOT_WARN_PCT };
  }
  try {
    const snap = await db.collection('Companies').doc(cc).collection('config').doc('warehouse').get();
    if (!snap || !snap.exists) {
      return { policy: DEFAULT_LOT_POLICY, warn_pct: DEFAULT_LOT_WARN_PCT };
    }
    const data = snap.data();
    const policy = isValidLotPolicy(data?.lot_policy) ? data.lot_policy : DEFAULT_LOT_POLICY;
    const warn_pct = typeof data?.lot_warn_pct === 'number' && data.lot_warn_pct >= 1 && data.lot_warn_pct <= 100
      ? data.lot_warn_pct
      : DEFAULT_LOT_WARN_PCT;
    return { policy, warn_pct };
  } catch {
    return { policy: DEFAULT_LOT_POLICY, warn_pct: DEFAULT_LOT_WARN_PCT };
  }
}

export async function precheckBlockPolicy(
  db: any,
  cc: string
): Promise<{ unassigned_non_food_items: number; unresolved_unassigned_shipments: number }> {
  if (!db || !cc) {
    return { unassigned_non_food_items: 0, unresolved_unassigned_shipments: 0 };
  }

  let unassigned_non_food_items = 0;

  const listsSnap = await db.collection('Companies').doc(cc).collection('Lists').get();
  for (const listDoc of listsSnap?.docs || []) {
    const itemsSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(listDoc.id).collection('Items').get();
    for (const itemDoc of itemsSnap?.docs || []) {
      const item = typeof itemDoc.data === 'function' ? itemDoc.data() : itemDoc.data;
      if (isLotItem(item) && item.is_food !== true) {
        const q = Number(item.quantity || 0);
        const assigned = Number(item.lot_assigned_qty || 0);
        if (q - assigned > 0) {
          unassigned_non_food_items++;
        }
      }
    }
  }

  const mvSnap = await db
    .collection('Companies')
    .doc(cc)
    .collection('LotMovements')
    .where('type', '==', 'OUT_UNASSIGNED')
    .where('unresolved', '==', true)
    .get();

  const unresolved_unassigned_shipments = mvSnap?.docs?.length || 0;

  return {
    unassigned_non_food_items,
    unresolved_unassigned_shipments,
  };
}
