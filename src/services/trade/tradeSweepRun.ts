import {
  SWEEP_GRACE_MS,
  sweepStuckExtraction,
} from './tradeSweepRefund';

export const SWEEP_BATCH = 20;
export const SWEEP_BUDGET_MS = 40_000;
export const SWEEP_MAX_ROUNDS = 5;

export function tradeCompanyCodeOf(ref: any): string | null {
  if (
    ref?.parent?.id === 'TradeDocuments' &&
    ref?.parent?.parent?.parent?.id === 'Companies' &&
    typeof ref.parent.parent.id === 'string' &&
    ref.parent.parent.id.length > 0
  ) {
    return ref.parent.parent.id;
  }
  return null;
}

export interface SweepExtractionsOpts {
  nowMs: number;
  deadlineMs: number;
  nowFn?: () => number;
}

export interface SweepExtractionsResult {
  processed: number;
  refunded: number;
  already_refunded: number;
  no_charge: number;
  skipped: number;
  skipped_invalid_key: number;
  failed: number;
  remaining: boolean;
}

export async function sweepStuckExtractions(
  db: any,
  opts: SweepExtractionsOpts
): Promise<SweepExtractionsResult> {
  const getNow = opts.nowFn || Date.now;
  let refunded = 0;
  let already_refunded = 0;
  let no_charge = 0;
  let skipped = 0;
  let skipped_invalid_key = 0;
  let failed = 0;
  let remaining = false;

  let round = 0;
  let lastCandidateCount = 0;

  while (round < SWEEP_MAX_ROUNDS) {
    round++;
    if (getNow() >= opts.deadlineMs) {
      remaining = true;
      break;
    }

    const snap = await db
      .collectionGroup('TradeDocuments')
      .where('status', '==', 'EXTRACTING')
      .where('lease_until', '<=', opts.nowMs - SWEEP_GRACE_MS)
      .orderBy('lease_until')
      .limit(SWEEP_BATCH)
      .get();

    lastCandidateCount = snap.docs.length;
    if (snap.empty) {
      break;
    }

    let roundInvalidCount = 0;

    for (const docSnap of snap.docs) {
      if (getNow() >= opts.deadlineMs) {
        remaining = true;
        break;
      }

      const cc = tradeCompanyCodeOf(docSnap.ref);
      if (!cc) {
        skipped++;
        continue;
      }

      try {
        const outcome = await sweepStuckExtraction(db, {
          cc,
          docId: docSnap.id,
          nowMs: opts.nowMs,
        });

        if (outcome === 'REFUNDED') refunded++;
        else if (outcome === 'ALREADY_REFUNDED') already_refunded++;
        else if (outcome === 'NO_CHARGE') no_charge++;
        else if (outcome === 'SKIPPED') skipped++;
        else if (outcome === 'SKIPPED_INVALID_KEY') {
          skipped_invalid_key++;
          roundInvalidCount++;
        }
      } catch {
        console.error('[trade-sweep] doc failed');
        failed++;
      }
    }

    if (remaining) {
      break;
    }

    const totalHandled = refunded + already_refunded + no_charge + skipped + failed;
    if (roundInvalidCount === 0 || totalHandled >= SWEEP_BATCH) {
      if (lastCandidateCount === SWEEP_BATCH) {
        remaining = true;
      }
      break;
    }

    if (round === SWEEP_MAX_ROUNDS && lastCandidateCount === SWEEP_BATCH) {
      remaining = true;
    }
  }

  const processed = refunded + already_refunded + no_charge;
  return {
    processed,
    refunded,
    already_refunded,
    no_charge,
    skipped,
    skipped_invalid_key,
    failed,
    remaining,
  };
}
