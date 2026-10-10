import { TradeDocError, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { canWriteType } from '@/lib/trade/tradeAccess';
import { loadVisibleDoc } from '@/services/trade/tradeDocQuery';
import { toDocView } from '@/lib/trade/tradeDocView';
import { computeBlockers } from '@/lib/trade/tradeReviewRules';
import { parseFieldsPatch } from '@/lib/trade/fieldsPatchInput';
import { applyFieldChanges } from '@/lib/trade/applyFieldChanges';
import { toKstDateString } from '@/lib/kst';

export async function patchTradeFields(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  rawBody: unknown,
  deps: { nowMs?: number } = {}
): Promise<{ status: 200; body: Record<string, unknown> }> {
  // ⓐ 사전 검사
  const { cc, access, d } = await loadVisibleDoc(db, actor, docId);
  if (!canWriteType(access, d.doc_type)) {
    throw new TradeDocError('FORBIDDEN');
  }
  if (d.status !== 'EXTRACTED') {
    throw new TradeDocError('INVALID_STATUS');
  }
  if (d.doc_type !== 'BL' && d.doc_type !== 'INVOICE' && d.doc_type !== 'PACKING') {
    throw new TradeDocError('INVALID_STATUS');
  }
  const parsed = parseFieldsPatch(rawBody, d.doc_type);

  // ⓑ 트랜잭션
  const nowMs = deps.nowMs ?? Date.now();
  const today = toKstDateString(new Date(nowMs));
  const docRef = tradeDocsCol(db, cc).doc(docId);

  const merged = await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) {
      throw new TradeDocError('DOC_NOT_FOUND');
    }
    const cur = snap.data();
    if (cur.status !== 'EXTRACTED') {
      throw new TradeDocError('INVALID_STATUS');
    }
    if (cur.rev !== parsed.rev) {
      throw new TradeDocError('REV_CONFLICT', null, { current_rev: cur.rev });
    }

    const applied = applyFieldChanges({
      docType: cur.doc_type,
      fields: cur.fields,
      history: Array.isArray(cur.history) ? cur.history : [],
      changes: parsed.changes,
      bulk: parsed.bulk,
      uid: actor.uid,
      nowMs,
      today,
    });

    const nextRev = cur.rev + 1;
    t.update(docRef, {
      fields: applied.fields,
      history: applied.history,
      updated_at: nowMs,
      rev: nextRev,
    });

    return {
      ...cur,
      fields: applied.fields,
      history: applied.history,
      updated_at: nowMs,
      rev: nextRev,
    };
  });

  // ⓒ 응답
  const blockers = computeBlockers(merged.doc_type, merged.fields);
  const docView = toDocView(docId, merged, access);

  return {
    status: 200,
    body: {
      ...docView,
      can_confirm: blockers.length === 0,
      blockers,
    },
  };
}
