import { readUsageState, writeReserveUsage, readRefundState, writeRefundUsage } from '@/services/usage/meteredUsage';
import { readParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import { planTransition } from './parcelIssueTransitions';

export interface ChargeBoxesActor {
  uid: string;
  company_code: string;
  [key: string]: unknown;
}

export interface ChargeBoxesOptions {
  cc: string;
  issueIds: string[];
  nowMs: number;
}

async function compensateBox(
  db: any,
  actor: ChargeBoxesActor,
  cc: string,
  issueId: string,
  nowMs: number
): Promise<void> {
  await db.runTransaction(async (t: any) => {
    const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
    const issueSnap = await t.get(issueRef);
    if (!issueSnap.exists) return;
    const issueData = issueSnap.data();
    if (issueData.state !== 'PENDING') return;

    const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issueData.carrier_code);
    const contractSnap = await t.get(contractRef);
    const contractDoc = contractSnap.exists ? contractSnap.data() : {};

    const shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(issueData.shipment_id);
    const shipSnap = await t.get(shipRef);
    const shipData = shipSnap.exists ? shipSnap.data() : {};

    const refundState = await readRefundState(t, db, { cc, feature: 'waybill_issue', unitKey: issueId });
    const idemLog = await readParcelIdemLog(t, db, cc, 'parcel_issue', issueData.op_key);

    const siblingIds = idemLog.existing?.issue_ids || [];
    const otherReads = siblingIds
      .filter((id: string) => id !== issueId)
      .map((id: string) => t.get(db.collection('Companies').doc(cc).collection('WaybillIssues').doc(id)));
    const otherSnaps = await Promise.all(otherReads);

    // K9: Refund invariant check
    const isCharged = (issueData.charged_coins && issueData.charged_coins > 0) || issueData.coin_ledger_id;
    if (isCharged) {
      const refRes = writeRefundUsage(t, db, refundState, {
        uid: actor.uid,
        description: '차감 경합 환불',
      });
      if (!refRes.refunded) {
        throw new Error('REFUND_INVARIANT_BROKEN');
      }
    }

    const trans = planTransition({
      from: 'PENDING',
      to: 'FAILED',
      counterValues: {
        in_flight: contractDoc.in_flight || 0,
        parcel_issue_pending: shipData.parcel_issue_pending || 0,
      },
      ctx: { actor: 'FINALIZE' },
    });
    if (!trans.ok) {
      throw Object.assign(new Error(trans.code), { status: 409, code: trans.code });
    }

    t.set(contractRef, { in_flight: trans.next.in_flight }, { merge: true });
    t.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
    t.set(
      issueRef,
      {
        state: 'FAILED',
        error_code: 'INSUFFICIENT_COINS',
        error_message: '코인이 부족합니다.',
        finalized_at: nowMs,
      },
      { merge: true }
    );

    const allFinished = otherSnaps.every((s: any) => s.exists && s.data().state !== 'PENDING');
    if (allFinished && idemLog.existing) {
      t.set(idemLog.ref, {
        state: 'DONE',
        response: { status: 402, code: 'INSUFFICIENT_COINS', error: '코인이 부족합니다.' },
        updated_at: nowMs,
      }, { merge: true });
    }
  });
}

export async function chargeBoxes(
  db: any,
  actor: ChargeBoxesActor,
  options: ChargeBoxesOptions
): Promise<void> {
  const { cc, issueIds, nowMs } = options;
  let hasInsufficientTokens = false;

  for (let i = 0; i < issueIds.length; i++) {
    const issueId = issueIds[i];
    try {
      await db.runTransaction(async (t: any) => {
        const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
        const issueSnap = await t.get(issueRef);
        if (!issueSnap.exists) return;
        const issueData = issueSnap.data();
        if (issueData.state !== 'PENDING') return;

        const usageState = await readUsageState(t, db, {
          cc,
          feature: 'waybill_issue',
          unitKey: issueId,
          uid: actor.uid,
          units: 1,
          ledgerStatus: 'PROCESSING',
          now: new Date(nowMs),
        });

        const res = writeReserveUsage(t, db, usageState, {
          cc,
          feature: 'waybill_issue',
          unitKey: issueId,
          uid: actor.uid,
          units: 1,
          ledgerStatus: 'PROCESSING',
          now: new Date(nowMs),
        });

        t.set(
          issueRef,
          {
            usage_month: res.month,
            charged_coins: res.coins,
            coin_ledger_id: res.ledgerId ?? null,
          },
          { merge: true }
        );
      });
    } catch (err: any) {
      if (
        err?.code === 'INSUFFICIENT_TOKENS' ||
        err?.message?.includes('Insufficient token balance') ||
        err?.message?.includes('INSUFFICIENT_TOKENS')
      ) {
        hasInsufficientTokens = true;
        break;
      }
      throw err;
    }
  }

  if (hasInsufficientTokens) {
    for (const id of issueIds) {
      await compensateBox(db, actor, cc, id, nowMs);
    }
    throw Object.assign(new Error('코인이 부족합니다.'), { status: 402, code: 'INSUFFICIENT_COINS' });
  }
}
