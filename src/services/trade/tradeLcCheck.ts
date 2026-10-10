import { createHash } from 'node:crypto';
import { TradeDocError, tradeDocsCol, tradeIdemCol } from '@/lib/trade/tradeDocModel';
import { loadVisibleDoc } from '@/services/trade/tradeDocQuery';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { parseLcCheckInput } from '@/lib/trade/lcCheckInput';
import { readLcContext } from '@/services/trade/lcContextRead';
import {
  pickDefaultInputs,
  resolveRefs,
  collectBlNumbers,
  LcInputDoc,
} from '@/lib/trade/pickLcInputs';
import { buildLcCheck } from '@/services/trade/lcCheckBuild';

function pickOthers(
  self: { id: string; rev: number; doc_type: any; fields: Record<string, any> },
  candidates: LcInputDoc[],
  includeDocIds: string[] | null
): LcInputDoc[] {
  if (includeDocIds) {
    const res = resolveRefs(self, candidates, includeDocIds.map((id) => ({ id })));
    if (!res.ok) {
      if (res.reason === 'MISSING') throw new TradeDocError('DOC_NOT_FOUND');
      throw new TradeDocError('INVALID_INPUT');
    }
    return res.docs;
  }
  return pickDefaultInputs(self, candidates);
}

export async function lcCheckDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  rawBody: unknown,
  save: boolean,
  deps: { nowMs?: number } = {}
): Promise<{ status: 200; body: Record<string, unknown> }> {
  const input = parseLcCheckInput(rawBody, save);
  const { cc, access, d } = await loadVisibleDoc(db, actor, docId);

  if (!access.v || (save && !access.sw)) throw new TradeDocError('FORBIDDEN');

  if (save) {
    if (d.status !== 'CONFIRMED') throw new TradeDocError('INVALID_STATUS');
    if (d.lc_id !== input.lc_id) throw new TradeDocError('INVALID_INPUT');
  } else if (d.status !== 'EXTRACTED' && d.status !== 'CONFIRMED') {
    throw new TradeDocError('INVALID_STATUS');
  }

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  const nowMs = deps.nowMs ?? Date.now();

  if (!save) {
    const lcContext = await readLcContext((x) => x.get(), db, cc, input.lc_id, scope);
    if (!lcContext.lc) throw new TradeDocError('LC_NOT_FOUND');
    const self = { id: docId, rev: d.rev, doc_type: d.doc_type, fields: d.fields };
    const pickedDocs = pickOthers(self, lcContext.candidates, input.include_doc_ids);
    const confirmedBls = collectBlNumbers(self, lcContext.candidates);

    const snapshot = buildLcCheck({
      lcId: input.lc_id,
      lc: lcContext.lc,
      self,
      others: pickedDocs,
      confirmedBlNumbers: confirmedBls,
      presentationDate: input.presentation_date,
      nowMs,
      uid: actor.uid,
      requestId: null,
    });

    return {
      status: 200,
      body: {
        items: snapshot.items,
        counts: snapshot.counts,
        uses_unconfirmed: d.status !== 'CONFIRMED',
        lc_id: input.lc_id,
        lc_rev: snapshot.lc_rev,
        doc_rev: d.rev,
        doc_refs: snapshot.doc_refs,
        presentation_date: input.presentation_date,
      },
    };
  }

  const sortedDocIds = input.include_doc_ids ? [...input.include_doc_ids].sort() : null;
  const requestHash = createHash('sha256')
    .update(JSON.stringify({
      doc_id: docId,
      lc_id: input.lc_id,
      presentation_date: input.presentation_date,
      include_doc_ids: sortedDocIds,
      doc_rev: input.doc_rev,
      expected_lc_rev: input.expected_lc_rev,
    }))
    .digest('hex');

  const idemHash = createHash('sha256').update(`${cc}\0lc_check_save\0${input.request_id}`).digest('hex').slice(0, 32);
  const idemId = 'lccheck_' + idemHash;
  const docRef = tradeDocsCol(db, cc).doc(docId);
  const idemRef = tradeIdemCol(db, cc).doc(idemId);

  const txRes = await db.runTransaction(async (t: any) => {
    const idemSnap = await t.get(idemRef);
    const docSnap = await t.get(docRef);
    const lcContext = await readLcContext((x) => t.get(x), db, cc, input.lc_id, scope);

    if (idemSnap.exists) {
      const idemData = idemSnap.data();
      if (idemData.request_hash === requestHash) return idemData.response as Record<string, unknown>;
      throw new TradeDocError('IDEMPOTENCY_MISMATCH');
    }

    if (!docSnap.exists) throw new TradeDocError('DOC_NOT_FOUND');
    const cur = docSnap.data();
    if (cur.status !== 'CONFIRMED') throw new TradeDocError('INVALID_STATUS');
    if (cur.rev !== input.doc_rev) throw new TradeDocError('REV_CONFLICT');
    if (!lcContext.lc) throw new TradeDocError('LC_NOT_FOUND');
    if (lcContext.lc.rev !== input.expected_lc_rev) throw new TradeDocError('REV_CONFLICT');

    const self = { id: docId, rev: cur.rev, doc_type: cur.doc_type, fields: cur.fields };
    const pickedDocs = pickOthers(self, lcContext.candidates, input.include_doc_ids);
    const confirmedBls = collectBlNumbers(self, lcContext.candidates);

    const snapshot = buildLcCheck({
      lcId: input.lc_id,
      lc: lcContext.lc,
      self,
      others: pickedDocs,
      confirmedBlNumbers: confirmedBls,
      presentationDate: input.presentation_date,
      nowMs,
      uid: actor.uid,
      requestId: input.request_id,
    });

    const nextRev = cur.rev + 1;
    t.update(docRef, { lc_check: snapshot, updated_at: nowMs, rev: nextRev });

    const resBody = { lc_check: snapshot, rev: nextRev };
    t.set(idemRef, {
      schema: 'trade_v1',
      operation: 'lc_check_save',
      request_hash: requestHash,
      doc_id: docId,
      response: resBody,
      created_at: nowMs,
      expires_at: nowMs + 30 * 86_400_000,
    });

    return resBody;
  });

  return { status: 200, body: txRes };
}
