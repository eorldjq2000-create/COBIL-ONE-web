export const IDEM_SWEEP_BATCH = 200;

export interface SweepTradeIdempotencyOpts {
  nowMs: number;
}

export interface SweepTradeIdempotencyResult {
  deleted: number;
  remaining: boolean;
}

export async function sweepExpiredTradeIdempotency(
  db: any,
  opts: { nowMs: number }
): Promise<SweepTradeIdempotencyResult> {
  const snap = await db
    .collectionGroup('TradeIdempotency')
    .where('expires_at', '<=', opts.nowMs)
    .orderBy('expires_at')
    .limit(IDEM_SWEEP_BATCH)
    .get();

  const candidateCount = snap.docs.length;
  const remaining = candidateCount === IDEM_SWEEP_BATCH;

  const validDocs = snap.docs.filter((doc: any) => {
    const ref = doc.ref;
    return (
      ref?.parent?.id === 'TradeIdempotency' &&
      ref?.parent?.parent?.parent?.id === 'Companies' &&
      typeof ref.parent.parent.id === 'string' &&
      ref.parent.parent.id.length > 0
    );
  });

  if (validDocs.length > 0) {
    const batch = db.batch();
    for (const doc of validDocs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
  }

  return {
    deleted: validDocs.length,
    remaining,
  };
}
