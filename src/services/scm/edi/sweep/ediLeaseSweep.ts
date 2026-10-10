import {
  EDI_SWEEP_ACTOR,
  companyCodeOf,
  type SweepStepResult,
} from './ediSweepShared';

export interface SweepExpiredSendLeasesOptions {
  nowMs: number;
  deadlineMs: number;
  limit: number;
  nowFn?: () => number;
}

export async function sweepExpiredSendLeases(
  db: any,
  options: SweepExpiredSendLeasesOptions
): Promise<SweepStepResult> {
  const { nowMs, deadlineMs, limit } = options;
  const nowFn = options.nowFn ?? Date.now;

  const snapshot = await db
    .collectionGroup('EdiDocuments')
    .where('status', '==', 'SENDING')
    .where('lease_until', '<=', nowMs)
    .orderBy('lease_until')
    .limit(limit)
    .get();

  let processed = 0;
  let skipped = 0;

  for (const docSnap of snapshot.docs) {
    if (nowFn() >= deadlineMs) {
      break;
    }

    const cc = companyCodeOf(docSnap.ref, 'EdiDocuments');
    if (!cc) {
      skipped++;
      continue;
    }

    try {
      const changed = await db.runTransaction(async (tx: any) => {
        const dSnap = await tx.get(docSnap.ref);
        if (!dSnap.exists) {
          return false;
        }
        const d = dSnap.data();

        let sRef: any = null;
        let sSnap: any = null;
        if (typeof d?.shipment_id === 'string' && d.shipment_id.trim()) {
          sRef = db
            .collection('Companies')
            .doc(cc)
            .collection('Shipments')
            .doc(d.shipment_id.trim());
          sSnap = await tx.get(sRef);
        }

        if (
          !(
            d?.status === 'SENDING' &&
            typeof d?.lease_until === 'number' &&
            d.lease_until <= nowMs
          )
        ) {
          return false;
        }

        tx.update(docSnap.ref, {
          status: 'FAILED',
          last_error: { code: 'LEASE_EXPIRED', message: 'LEASE_EXPIRED' },
          updated_at: nowMs,
          updated_by: EDI_SWEEP_ACTOR,
        });

        if (sSnap?.exists && sSnap.data()?.edi_856?.doc_id === docSnap.id) {
          tx.update(sRef, {
            'edi_856.status': 'FAILED',
            'edi_856.at': nowMs,
            updated_at: nowMs,
          });
        }

        return true;
      });

      if (changed) {
        processed++;
      } else {
        skipped++;
      }
    } catch {
      skipped++;
    }
  }

  return {
    step: 'lease',
    ok: true,
    processed,
    skipped,
  };
}
