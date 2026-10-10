import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { toKstDateString } from '@/lib/kst';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { TradeDocError, tradeDocsCol, TRADE_LEASE_MS } from '@/lib/trade/tradeDocModel';
import { resolveTradeAccess, canReadType, canWriteType, isTradeOpen } from '@/lib/trade/tradeAccess';
import { TradeObjectStore, FieldRetryExtractor } from '@/lib/trade/adapters/tradeAdapterTypes';
import { UPSTAGE_TERMS_VERIFIED } from '@/lib/trade/adapters/upstagePolicy';
import { validateTradeFields } from '@/lib/trade/validateTradeFields';
import { compareRetry } from '@/lib/trade/retryCompare';
import { writeUsageExtras } from '@/services/usage/usageMonthly';
import { StoredField, pickRetryTargets, summarizeFields, toCandidateStrings } from './tradeFieldStore';

const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_RETRY_CALLS = 3;

export async function advanceDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  deps: { store: TradeObjectStore; retryer: FieldRetryExtractor; nowMs?: number; termsVerified?: boolean }
): Promise<{ status: 200; body: Record<string, unknown> }> {
  if (!DOC_ID_REGEX.test(docId)) throw new TradeDocError('DOC_NOT_FOUND');
  const cc = actor.userData?.company_code;
  const access = await resolveTradeAccess(db, actor);
  if (actor.userData?.role === 'viewer') throw new TradeDocError('FORBIDDEN');
  if (!(await isTradeOpen(db, cc))) throw new TradeDocError('NOT_OPEN');

  const docRef = tradeDocsCol(db, cc).doc(docId);
  const docSnap = await docRef.get();
  if (!docSnap.exists) throw new TradeDocError('DOC_NOT_FOUND');
  const d = docSnap.data();

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  if (scope !== 'ALL' && filterByScope([d], scope).length === 0) throw new TradeDocError('DOC_NOT_FOUND');
  if (!canReadType(access, d.doc_type)) throw new TradeDocError('DOC_NOT_FOUND');
  if (!canWriteType(access, d.doc_type)) throw new TradeDocError('FORBIDDEN');

  if (d.status === 'EXTRACTED') {
    return {
      status: 200,
      body: { status: 'EXTRACTED', doc_type: d.doc_type, page_count: d.page_count, fields: d.fields, summary: summarizeFields(d.fields) },
    };
  }
  if (d.status !== 'RETRYING') throw new TradeDocError('INVALID_STATUS');

  const nowMs = deps.nowMs ?? Date.now();
  const leaseToken = nowMs + TRADE_LEASE_MS.advance;

  await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
    const cur = snap.data();
    if (cur.status !== 'RETRYING') throw new TradeDocError('INVALID_STATUS');
    if (cur.lease_until !== null && cur.lease_until > nowMs) throw new TradeDocError('EXTRACT_IN_PROGRESS');
    t.set(docRef, { lease_until: leaseToken, updated_at: nowMs }, { merge: true });
  });

  const isVerified = deps.termsVerified !== undefined ? deps.termsVerified : UPSTAGE_TERMS_VERIFIED;
  const targets = pickRetryTargets(d.fields);
  const updatedFields: Record<string, StoredField> = { ...d.fields };
  const retriedFieldNames: string[] = [];
  let attemptedCallsCount = 0;
  let successCallsCount = 0;

  if (isVerified === true && targets.length > 0 && Array.isArray(d.files) && d.files.length > 0) {
    const isPdf = d.files[0]?.mime === 'application/pdf';
    const groups: { file: any; fieldNames: string[] }[] = [];

    if (isPdf) {
      groups.push({ file: d.files[0], fieldNames: targets });
    } else {
      const pageMap = new Map<number, string[]>();
      for (const target of targets) {
        const p = d.fields[target]?.page;
        const pageNum = typeof p === 'number' && p >= 1 && p <= d.files.length ? p : 1;
        const list = pageMap.get(pageNum) || [];
        list.push(target);
        pageMap.set(pageNum, list);
      }
      const sortedPages = Array.from(pageMap.keys()).sort((a, b) => a - b);
      for (const p of sortedPages.slice(0, MAX_RETRY_CALLS)) {
        groups.push({ file: d.files[p - 1], fieldNames: pageMap.get(p)! });
      }
    }

    for (const group of groups) {
      attemptedCallsCount += 1;
      retriedFieldNames.push(...group.fieldNames);
      try {
        const bytes = await deps.store.read(group.file.r2_key);
        const retryRes = await deps.retryer.retry({
          file: { bytes, mime: group.file.mime }, docType: d.doc_type, fieldNames: group.fieldNames,
        });
        successCallsCount += 1;

        for (const name of group.fieldNames) {
          const retryItem = retryRes.fields?.[name];
          if (!retryItem || retryItem.value === undefined) continue;

          const stored = updatedFields[name];
          const today = toKstDateString(new Date(nowMs));
          const valRes = validateTradeFields(
            d.doc_type,
            { [name]: { value: retryItem.value, evidence_text: stored.evidence_text, page: stored.page === null ? undefined : stored.page } },
            { today, trust: { [name]: 1 } }
          )[name];

          const cmp = compareRetry(
            { value: stored.value, status: stored.status, source: stored.source, reason: stored.reason === null ? undefined : stored.reason },
            { value: valRes.value, status: valRes.status, reason: valRes.reason }
          );

          updatedFields[name] = {
            ...stored,
            status: cmp.status,
            value: cmp.value,
            source: cmp.source as any,
            candidates: toCandidateStrings(cmp.candidates),
            reason: cmp.reason === undefined ? null : cmp.reason,
            normalized: cmp.source === 'gemini+upstage' && cmp.status === 'OK' ? (valRes.normalized === undefined ? null : valRes.normalized) : stored.normalized,
          };
        }
      } catch {
        // Keep group fields as-is on error
      }
    }
  }

  await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
    const cur = snap.data();
    if (cur.status !== 'RETRYING' || cur.lease_until !== leaseToken) throw new TradeDocError('LEASE_LOST');

    const curEngine = cur.engine || {};
    t.set(docRef, {
      fields: updatedFields,
      status: 'EXTRACTED',
      engine: { ...curEngine, retried_fields: retriedFieldNames, retry_provider: successCallsCount > 0 ? 'upstage' : (curEngine.retry_provider ?? null) },
      lease_until: null, updated_at: nowMs, rev: (cur.rev || 0) + 1,
    }, { merge: true });

    if (attemptedCallsCount > 0) {
      writeUsageExtras(t, db, { cc, feature: 'trade_doc', month: usageMonthId(new Date(nowMs)) }, { retried_docs: 1 });
    }
  });

  return {
    status: 200,
    body: { status: 'EXTRACTED', doc_type: d.doc_type, page_count: d.page_count, fields: updatedFields, summary: summarizeFields(updatedFields) },
  };
}
