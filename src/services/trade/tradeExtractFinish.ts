import { FieldValue } from 'firebase-admin/firestore';
import { TradeDocError, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { readRefundState, writeRefundUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';
import { StoredField, pickRetryTargets } from './tradeFieldStore';

export interface FinishExtractedArgs {
  cc: string;
  docId: string;
  leaseToken: number;
  nowMs: number;
  docType: 'BL' | 'INVOICE' | 'PACKING';
  fields: Record<string, StoredField>;
  modelVersion: string;
}

export async function finishExtracted(
  db: any,
  args: FinishExtractedArgs
): Promise<{ status: 'EXTRACTED' | 'RETRYING' }> {
  const docRef = tradeDocsCol(db, args.cc).doc(args.docId);

  return db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) {
      throw new TradeDocError('DOC_NOT_FOUND');
    }
    const d = snap.data();
    if (d.status !== 'EXTRACTING' || d.lease_until !== args.leaseToken) {
      throw new TradeDocError('LEASE_LOST');
    }

    const nextStatus: 'EXTRACTED' | 'RETRYING' =
      pickRetryTargets(args.fields).length > 0 ? 'RETRYING' : 'EXTRACTED';

    t.set(
      docRef,
      {
        doc_type: args.docType,
        fields: args.fields,
        status: nextStatus,
        engine: {
          primary: 'gemini',
          model_version: args.modelVersion,
          retried_fields: [],
          retry_provider: null,
        },
        error: null,
        lease_until: null,
        updated_at: args.nowMs,
        rev: (d.rev || 0) + 1,
      },
      { merge: true }
    );

    return { status: nextStatus };
  });
}

export interface FinishFailedArgs {
  cc: string;
  docId: string;
  uid: string;
  leaseToken: number;
  nowMs: number;
  code: 'EXTRACT_FAILED' | 'TIMEOUT' | 'EMPTY' | 'UNKNOWN_TYPE';
}

export async function finishFailed(db: any, args: FinishFailedArgs): Promise<void> {
  const docRef = tradeDocsCol(db, args.cc).doc(args.docId);

  await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) {
      throw new TradeDocError('DOC_NOT_FOUND');
    }
    const d = snap.data();
    if (d.status !== 'EXTRACTING' || d.lease_until !== args.leaseToken) {
      throw new TradeDocError('LEASE_LOST');
    }

    const rstate = await readRefundState(t, db, {
      cc: args.cc,
      feature: 'trade_doc',
      unitKey: d.charge_key,
    });

    const refundRes = writeRefundUsage(t, db, rstate, {
      uid: args.uid,
      description: '무역 서류 추출 실패 환불',
    });

    if (!refundRes.refunded) {
      throw new Error('REFUND_INVARIANT_BROKEN');
    }

    if (rstate.charge.mode === 'TRIAL') {
      const trialRef = db
        .collection('Companies')
        .doc(args.cc)
        .collection('Settings')
        .doc('UsageTrials');
      t.set(trialRef, { trade_doc_used: FieldValue.increment(-1) }, { merge: true });
    }

    writeUsageExtras(
      t,
      db,
      { cc: args.cc, feature: 'trade_doc', month: rstate.charge.month },
      { pages: -d.page_count }
    );

    t.set(
      docRef,
      {
        status: 'FAILED',
        error: { code: args.code },
        lease_until: null,
        charge_key: `trade_extract:${args.docId}:${(d.attempts || 0) + 1}`,
        updated_at: args.nowMs,
        rev: (d.rev || 0) + 1,
      },
      { merge: true }
    );
  });
}
