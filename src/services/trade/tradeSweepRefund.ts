import { FieldValue } from 'firebase-admin/firestore';
import { tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { validateUnitKey } from '@/lib/usage/usageFeatures';
import { readRefundState, writeRefundUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';

export const SWEEP_GRACE_MS = 60_000;
export const SWEEP_ACTOR = 'system:trade-sweep';
export type SweepOutcome =
  | 'REFUNDED'
  | 'ALREADY_REFUNDED'
  | 'NO_CHARGE'
  | 'SKIPPED'
  | 'SKIPPED_INVALID_KEY';

export async function sweepStuckExtraction(
  db: any,
  args: { cc: string; docId: string; nowMs: number }
): Promise<SweepOutcome> {
  const docRef = tradeDocsCol(db, args.cc).doc(args.docId);

  return db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) return 'SKIPPED';
    const d = snap.data();

    if (
      d.status !== 'EXTRACTING' ||
      typeof d.lease_until !== 'number' ||
      d.lease_until > args.nowMs - SWEEP_GRACE_MS ||
      typeof d.charge_key !== 'string'
    ) {
      return 'SKIPPED';
    }

    try {
      validateUnitKey(d.charge_key);
    } catch (e: any) {
      if (e?.code !== 'USAGE_KEY_INVALID') throw e;
      console.error('[trade-sweep] invalid charge key');
      t.set(
        docRef,
        {
          status: 'FAILED',
          error: { code: 'TIMEOUT' },
          lease_until: null,
          sweep_note: 'INVALID_CHARGE_KEY',
          failed_at: args.nowMs,
          updated_at: args.nowMs,
          rev: (d.rev || 0) + 1,
        },
        { merge: true }
      );
      return 'SKIPPED_INVALID_KEY';
    }

    const rstate = await readRefundState(t, db, {
      cc: args.cc,
      feature: 'trade_doc',
      unitKey: d.charge_key,
    });

    let outcome: SweepOutcome;
    if (!rstate.exists) {
      outcome = 'NO_CHARGE';
    } else if (rstate.alreadyRefunded) {
      outcome = 'ALREADY_REFUNDED';
    } else {
      const refundRes = writeRefundUsage(t, db, rstate, {
        uid: SWEEP_ACTOR,
        description: '무역 서류 멈춘 추출 환불',
      });
      if (!refundRes.refunded) {
        outcome = 'ALREADY_REFUNDED';
      } else {
        outcome = 'REFUNDED';
        if (rstate.charge.mode === 'TRIAL') {
          const trialRef = db
            .collection('Companies')
            .doc(args.cc)
            .collection('Settings')
            .doc('UsageTrials');
          t.set(trialRef, { trade_doc_used: FieldValue.increment(-1) }, { merge: true });
        }
        if (Number.isInteger(d.page_count) && d.page_count >= 0) {
          writeUsageExtras(
            t,
            db,
            { cc: args.cc, feature: 'trade_doc', month: rstate.charge.month },
            { pages: -d.page_count }
          );
        }
      }
    }

    t.set(
      docRef,
      {
        status: 'FAILED',
        error: { code: 'TIMEOUT' },
        lease_until: null,
        charge_key: `trade_extract:${args.docId}:${(d.attempts || 0) + 1}`,
        updated_at: args.nowMs,
        rev: (d.rev || 0) + 1,
      },
      { merge: true }
    );

    return outcome;
  });
}
