import {
  EDI_SWEEP_ACTOR,
  companyCodeOf,
  type SweepStepResult,
} from './ediSweepShared';

export interface SweepExpiredRawOptions {
  nowMs: number;
  deadlineMs: number;
  limit: number;
  nowFn?: () => number;
}

export async function sweepExpiredRaw(
  db: any,
  options: SweepExpiredRawOptions
): Promise<SweepStepResult> {
  const { nowMs, deadlineMs, limit } = options;
  const nowFn = options.nowFn ?? Date.now;

  const snapshot = await db
    .collectionGroup('EdiDocuments')
    .where('raw_expires_at', '<=', nowMs)
    .orderBy('raw_expires_at')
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

        const rawRef = docSnap.ref.collection('Payload').doc('raw');
        const rawSnap = await tx.get(rawRef);

        if (
          !(
            typeof d?.raw_expires_at === 'number' &&
            d.raw_expires_at <= nowMs &&
            !d?.raw_purged_at &&
            d?.status !== 'SENDING' &&
            d?.status !== 'CONFIRMING'
          )
        ) {
          return false;
        }

        if (rawSnap?.exists) {
          tx.delete(rawRef);
        }

        tx.update(docSnap.ref, {
          raw_purged_at: nowMs,
          raw_purge_type: 'EXPIRED',
          raw_expires_at: null,
          updated_at: nowMs,
          updated_by: EDI_SWEEP_ACTOR,
        });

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
    step: 'raw',
    ok: true,
    processed,
    skipped,
  };
}
