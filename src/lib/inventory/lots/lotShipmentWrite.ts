import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';

export interface LotShipmentStats {
  lot_out_qty: number;
  assigned_qty: number;
  unassigned_qty: number;
  unassigned_shipments: number;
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
