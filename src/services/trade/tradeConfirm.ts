import { TradeDocError, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { canWriteType } from '@/lib/trade/tradeAccess';
import { loadVisibleDoc } from '@/services/trade/tradeDocQuery';
import { toDocView } from '@/lib/trade/tradeDocView';
import { computeBlockers } from '@/lib/trade/tradeReviewRules';
import { parseYmd } from '@/lib/trade/ucpDates';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { readLcContext } from '@/services/trade/lcContextRead';
import {
  pickDefaultInputs,
  resolveRefs,
  collectBlNumbers,
  LcInputDoc,
} from '@/lib/trade/pickLcInputs';
import { buildLcCheck, LcCheckSnapshot } from '@/services/trade/lcCheckBuild';

const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

interface ParsedConfirmInput {
  rev: number;
  presentation_date: string | null;
  doc_refs: Array<{ id: string; rev: number }> | null;
}

function parseRef(item: unknown): { id: string; rev: number } {
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new TradeDocError('INVALID_INPUT');
  const r = item as Record<string, unknown>;
  if (Object.keys(r).length !== 2 || typeof r.id !== 'string' || !DOC_ID_REGEX.test(r.id)) throw new TradeDocError('INVALID_INPUT');
  if (typeof r.rev !== 'number' || !Number.isInteger(r.rev) || r.rev < 1) throw new TradeDocError('INVALID_INPUT');
  return { id: r.id, rev: r.rev };
}

function parseConfirmInput(body: unknown): ParsedConfirmInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TradeDocError('INVALID_INPUT');
  const rec = body as Record<string, unknown>;
  const allowed = ['rev', 'presentation_date', 'doc_refs'];
  for (const k of Object.keys(rec)) {
    if (!allowed.includes(k)) throw new TradeDocError('INVALID_INPUT');
  }

  const rawRev = rec.rev;
  if (typeof rawRev !== 'number' || !Number.isInteger(rawRev) || rawRev < 1) throw new TradeDocError('INVALID_INPUT');

  let presentation_date: string | null = null;
  if ('presentation_date' in rec && rec.presentation_date !== null && rec.presentation_date !== undefined) {
    if (typeof rec.presentation_date !== 'string' || !parseYmd(rec.presentation_date)) throw new TradeDocError('PRESENTATION_DATE_INVALID');
    presentation_date = rec.presentation_date;
  }

  let doc_refs: Array<{ id: string; rev: number }> | null = null;
  if ('doc_refs' in rec && rec.doc_refs !== null && rec.doc_refs !== undefined) {
    if (!Array.isArray(rec.doc_refs) || rec.doc_refs.length > 10) throw new TradeDocError('INVALID_INPUT');
    doc_refs = rec.doc_refs.map(parseRef);
  }

  return { rev: rawRev, presentation_date, doc_refs };
}

export async function confirmTradeDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  rawBody: unknown,
  deps: { nowMs?: number } = {}
): Promise<{ status: 200; body: Record<string, unknown> }> {
  const parsed = parseConfirmInput(rawBody);

  const { cc, access, d } = await loadVisibleDoc(db, actor, docId);
  if (!canWriteType(access, d.doc_type)) throw new TradeDocError('FORBIDDEN');
  if (d.status !== 'EXTRACTED') throw new TradeDocError('INVALID_STATUS');
  if (parsed.doc_refs && (d.lc_id === null || d.lc_id === undefined)) throw new TradeDocError('INVALID_INPUT');

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  const nowMs = deps.nowMs ?? Date.now();
  const docRef = tradeDocsCol(db, cc).doc(docId);

  const merged = await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
    const cur = snap.data();

    let lcCtx: { lc: Record<string, any> | null; candidates: LcInputDoc[] } | null = null;
    if (cur.lc_id) {
      lcCtx = await readLcContext((x) => t.get(x), db, cc, cur.lc_id, scope);
    }

    const shipRef =
      cur.doc_type === 'BL' && cur.shipment_id
        ? db.collection('Companies').doc(cc).collection('Shipments').doc(cur.shipment_id)
        : null;
    const shipSnap = shipRef ? await t.get(shipRef) : null;

    if (cur.status !== 'EXTRACTED') throw new TradeDocError('INVALID_STATUS');
    if (cur.rev !== parsed.rev) throw new TradeDocError('REV_CONFLICT');
    const blockers = computeBlockers(cur.doc_type, cur.fields);
    if (blockers.length > 0) throw new TradeDocError('CONFIRM_BLOCKED', null, { blockers });
    if (cur.lc_id && (!lcCtx || lcCtx.lc === null)) throw new TradeDocError('LC_NOT_FOUND');

    let snapshot: LcCheckSnapshot | null = null;
    if (cur.lc_id && lcCtx && lcCtx.lc) {
      const self = { id: docId, rev: cur.rev, doc_type: cur.doc_type, fields: cur.fields };
      let pickedDocs: LcInputDoc[];
      if (parsed.doc_refs) {
        const resolved = resolveRefs(self, lcCtx.candidates, parsed.doc_refs);
        if (!resolved.ok) {
          if (resolved.reason === 'MISSING' || resolved.reason === 'REV') throw new TradeDocError('INPUT_CHANGED');
          throw new TradeDocError('INVALID_INPUT');
        }
        pickedDocs = resolved.docs;
      } else {
        pickedDocs = pickDefaultInputs(self, lcCtx.candidates);
      }

      const confirmedBls = collectBlNumbers(self, lcCtx.candidates);
      snapshot = buildLcCheck({
        lcId: cur.lc_id,
        lc: lcCtx.lc,
        self,
        others: pickedDocs,
        confirmedBlNumbers: confirmedBls,
        presentationDate: parsed.presentation_date,
        nowMs,
        uid: actor.uid,
        requestId: null,
      });
    }

    const nextRev = cur.rev + 1;
    t.update(docRef, {
      status: 'CONFIRMED',
      confirmed_by: actor.uid,
      confirmed_at: nowMs,
      lc_check: snapshot,
      updated_at: nowMs,
      rev: nextRev,
    });

    if (shipSnap && shipSnap.exists && shipRef) {
      const blNum = typeof cur.fields?.bl_number?.value === 'string' ? cur.fields.bl_number.value : '';
      t.update(shipRef, { trade_docs: { bl_doc_id: docId, bl_number: blNum } });
    }

    return {
      ...cur,
      status: 'CONFIRMED',
      confirmed_by: actor.uid,
      confirmed_at: nowMs,
      lc_check: snapshot,
      updated_at: nowMs,
      rev: nextRev,
    };
  });

  return {
    status: 200,
    body: toDocView(docId, merged, access),
  };
}
