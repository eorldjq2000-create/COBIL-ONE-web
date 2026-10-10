import { createHash } from 'node:crypto';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { checkRateLimit } from '@/lib/rateLimit';
import { toKstDateString } from '@/lib/kst';
import { TradeDocError, tradeDocsCol, TRADE_LEASE_MS } from '@/lib/trade/tradeDocModel';
import { resolveTradeAccess, canReadType, canWriteType, isTradeOpen } from '@/lib/trade/tradeAccess';
import { TradeAdapterError, TradeExtractor, TradeFile, TradeObjectStore } from '@/lib/trade/adapters/tradeAdapterTypes';
import { validateTradeFields, FieldTrustInput } from '@/lib/trade/validateTradeFields';
import { readUsageState, writeReserveUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';
import { buildStoredFields, summarizeFields } from './tradeFieldStore';
import { finishExtracted, finishFailed } from './tradeExtractFinish';

const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export function assertExtractable(d: any): void {
  if (!d || typeof d !== 'object') throw new TradeDocError('INVALID_STATUS');
  if (d.status === 'UPLOADED') return;
  if (d.status === 'FAILED') {
    const allowed = ['EXTRACT_FAILED', 'TIMEOUT', 'EMPTY', 'UNKNOWN_TYPE'];
    if (d.error && typeof d.error === 'object' && allowed.includes(d.error.code)) return;
    throw new TradeDocError('INVALID_STATUS');
  }
  if (d.status === 'EXTRACTING') throw new TradeDocError('EXTRACT_IN_PROGRESS');
  if (d.status === 'RETRYING' || d.status === 'EXTRACTED' || d.status === 'CONFIRMED') {
    throw new TradeDocError('ALREADY_EXTRACTED');
  }
  throw new TradeDocError('INVALID_STATUS');
}

export async function extractDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  deps: { store: TradeObjectStore; extractor: TradeExtractor; trust: FieldTrustInput; nowMs?: number }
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
  assertExtractable(d);

  const nowMs = deps.nowMs ?? Date.now();
  const rateRes = await checkRateLimit(`trade:extract:u:${cc}:${actor.uid}`, 1, 10);
  if (!rateRes.success) {
    const retrySec = Math.max(1, Math.ceil((rateRes.reset - nowMs) / 1000));
    throw new TradeDocError('RATE_LIMITED', retrySec);
  }

  const leaseToken = nowMs + TRADE_LEASE_MS.extract;
  let leased: { leaseToken: number; docType: any; files: any[]; pageCount: number };

  try {
    leased = await db.runTransaction(async (t: any) => {
      const snap = await t.get(docRef);
      if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
      const cur = snap.data();
      assertExtractable(cur);

      const uState = await readUsageState(t, db, {
        cc, feature: 'trade_doc', unitKey: cur.charge_key, uid: actor.uid, units: 1, pages: cur.page_count, now: new Date(nowMs),
      });
      const uRes = writeReserveUsage(t, db, uState, {
        cc, feature: 'trade_doc', unitKey: cur.charge_key, uid: actor.uid, units: 1, pages: cur.page_count, now: new Date(nowMs),
      });
      if (uRes.replay) throw new TradeDocError('EXTRACT_IN_PROGRESS');

      writeUsageExtras(t, db, { cc, feature: 'trade_doc', month: uRes.month }, { pages: cur.page_count });
      t.set(docRef, {
        status: 'EXTRACTING', lease_until: leaseToken, attempts: (cur.attempts || 0) + 1, error: null, updated_at: nowMs, rev: (cur.rev || 0) + 1,
      }, { merge: true });

      return { leaseToken, docType: cur.doc_type, files: cur.files, pageCount: cur.page_count };
    });
  } catch (txErr: any) {
    if (txErr?.code === 'INSUFFICIENT_TOKENS' || txErr?.message === 'INSUFFICIENT_TOKENS' || txErr?.message === 'Insufficient token balance') {
      throw new TradeDocError('INSUFFICIENT_TOKENS');
    }
    throw txErr;
  }

  let currentDocType = leased.docType;
  try {
    const readFiles: TradeFile[] = [];
    for (const file of leased.files) {
      const bytes = await deps.store.read(file.r2_key);
      const sha = createHash('sha256').update(bytes).digest('hex');
      if (sha !== file.sha256) throw new TradeAdapterError('EXTRACT_FAILED');
      readFiles.push({ bytes, mime: file.mime });
    }

    if (currentDocType === 'AUTO') {
      const classified = await deps.extractor.classify({ files: readFiles });
      if (classified === 'UNKNOWN') throw { code: 'UNKNOWN_TYPE' };
      currentDocType = classified;
    }

    const result = await deps.extractor.extract({ files: readFiles, docType: currentDocType });
    const today = toKstDateString(new Date(nowMs));
    const validated = validateTradeFields(currentDocType, result.fields, { today, trust: deps.trust });
    const fields = buildStoredFields(result.fields, validated);

    const fin = await finishExtracted(db, {
      cc, docId, leaseToken: leased.leaseToken, nowMs, docType: currentDocType, fields, modelVersion: result.model_version,
    });

    return {
      status: 200,
      body: { status: fin.status, doc_type: currentDocType, page_count: leased.pageCount, fields, summary: summarizeFields(fields) },
    };
  } catch (extErr: any) {
    let code: 'EXTRACT_FAILED' | 'TIMEOUT' | 'EMPTY' | 'UNKNOWN_TYPE' = 'EXTRACT_FAILED';
    if (extErr?.code === 'UNKNOWN_TYPE') {
      code = 'UNKNOWN_TYPE';
    } else if (extErr instanceof TradeAdapterError || extErr?.name === 'TradeAdapterError') {
      if (extErr.code === 'TIMEOUT') code = 'TIMEOUT';
      else if (extErr.code === 'EMPTY') code = 'EMPTY';
      else code = 'EXTRACT_FAILED';
    } else {
      console.error('[trade] extract unexpected');
      code = 'EXTRACT_FAILED';
    }

    await finishFailed(db, { cc, docId, uid: actor.uid, leaseToken: leased.leaseToken, nowMs, code });
    return {
      status: 200,
      body: { status: 'FAILED', doc_type: currentDocType, page_count: leased.pageCount, error: { code }, refunded: true },
    };
  }
}
