import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';

export interface LotShipmentStats {
  lot_out_qty: number;
  assigned_qty: number;
  unassigned_qty: number;
  unassigned_shipments: number;
}

export function buildLotMovementData(
  m: any,
  itemRef: any,
  company_code: string,
  params?: { lotPurpose?: any; actor?: { uid: string }; nowMs?: number; lotMeta?: Record<string, unknown> }
) {
  const path = (itemRef as any)?.path || '';
  const whId = itemRef?.parent?.parent?.id || path.match(/(?:Warehouses|Lists)\/([^/]+)/)?.[1] || null;
  return {
    purpose: params?.lotPurpose ?? null,
    by: params?.actor?.uid ?? null,
    at: new Date(params?.nowMs ?? Date.now()),
    inventory_item_id: itemRef?.id ?? null,
    warehouse_id: whId,
    ...(params?.lotMeta || {}),
    month: m.kst_date ? m.kst_date.slice(0, 7) : null,
    ...m,
    ...(company_code ? { company_code } : {}),
  };
}

export function writeLotShipmentStatsInTx(
  tx: any,
  db: any,
  cc: string,
  stats: LotShipmentStats,
  nowMs: number
): void {
  const kstMonth = toKstDateString(new Date(nowMs)).slice(0, 7);
  const statsRef = db.collection('Companies').doc(cc).collection('LotMonthStats').doc(kstMonth);
  tx.set(
    statsRef,
    {
      lot_out_qty: FieldValue.increment(stats.lot_out_qty),
      assigned_qty: FieldValue.increment(stats.assigned_qty),
      unassigned_qty: FieldValue.increment(stats.unassigned_qty),
      unassigned_shipments: FieldValue.increment(stats.unassigned_shipments),
    },
    { merge: true }
  );
}
