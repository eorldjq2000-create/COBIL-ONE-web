import { createHash } from 'node:crypto';
import { parseIdempotencyKey } from '@/lib/logistics/idempotencyKey';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { docBranchUid } from '@/lib/branch/docBranch';
import { tradeUploadKey } from '@/lib/trade/adapters/tradeObjectStore';
import { TradeObjectStore } from '@/lib/trade/adapters/tradeAdapterTypes';
import { TradeDocError, tradeDocsCol, tradeIdemCol } from '@/lib/trade/tradeDocModel';
import { parseCreateInput, createRequestHash } from '@/lib/trade/tradeDocInput';
import { resolveTradeAccess, canWriteType, isTradeOpen } from '@/lib/trade/tradeAccess';

export async function createTradeDocument(
  db: any,
  actor: { uid: string; userData: any },
  rawBody: unknown,
  idemHeader: unknown,
  deps: { store: TradeObjectStore; nowMs?: number }
): Promise<{ status: 200 | 201; body: Record<string, unknown> }> {
  const cc = actor.userData?.company_code;
  const access = await resolveTradeAccess(db, actor);
  if (!(access.w || access.sw)) {
    throw new TradeDocError('FORBIDDEN');
  }

  const parsedIdem = parseIdempotencyKey(idemHeader);
  if (!parsedIdem.ok) {
    throw new TradeDocError('INVALID_IDEMPOTENCY_KEY');
  }
  const idemKey = parsedIdem.key;

  const input = parseCreateInput(rawBody);

  if (!canWriteType(access, input.doc_type)) {
    throw new TradeDocError('FORBIDDEN');
  }
  if (input.lc_id !== null && !access.sw) {
    throw new TradeDocError('FORBIDDEN');
  }

  const open = await isTradeOpen(db, cc);
  if (!open) {
    throw new TradeDocError('NOT_OPEN');
  }

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  const requestHash = createRequestHash(input);
  const idemHash = createHash('sha256')
    .update(`${cc}\0trade_doc_create\0${idemKey}`)
    .digest('hex')
    .slice(0, 32);
  const idemId = 'create_' + idemHash;

  const txRes = await db.runTransaction(async (t: any) => {
    const idemRef = tradeIdemCol(db, cc).doc(idemId);
    const idemSnap = await t.get(idemRef);

    const shipRef = input.shipment_id
      ? db.collection('Companies').doc(cc).collection('Shipments').doc(input.shipment_id)
      : null;
    const shipSnap = shipRef ? await t.get(shipRef) : null;

    const lcRef = input.lc_id
      ? db.collection('Companies').doc(cc).collection('LettersOfCredit').doc(input.lc_id)
      : null;
    const lcSnap = lcRef ? await t.get(lcRef) : null;

    if (idemSnap.exists) {
      const idemData = idemSnap.data();
      if (idemData.request_hash === requestHash) {
        return { replay: true, docId: idemData.doc_id as string };
      }
      throw new TradeDocError('IDEMPOTENCY_MISMATCH');
    }

    if (input.shipment_id !== null) {
      if (!shipSnap || !shipSnap.exists) {
        throw new TradeDocError('SHIPMENT_NOT_FOUND');
      }
      const shipData = shipSnap.data();
      if (scope !== 'ALL' && filterByScope([shipData], scope).length === 0) {
        throw new TradeDocError('SHIPMENT_NOT_FOUND');
      }
    }

    if (input.lc_id !== null) {
      if (!lcSnap || !lcSnap.exists) {
        throw new TradeDocError('LC_NOT_FOUND');
      }
      const lcData = lcSnap.data();
      if (lcData.archived_at != null) {
        throw new TradeDocError('LC_NOT_FOUND');
      }
      if (scope !== 'ALL' && filterByScope([lcData], scope).length === 0) {
        throw new TradeDocError('LC_NOT_FOUND');
      }
    }

    const docRef = tradeDocsCol(db, cc).doc();
    const nowMs = deps.nowMs ?? Date.now();
    const shipData = shipSnap && shipSnap.exists ? shipSnap.data() : null;
    const branchUid = docBranchUid({ actor: actor.userData, source: shipData });

    t.set(docRef, {
      doc_type: input.doc_type,
      files: input.files.map((f, n) => ({
        upload_key: tradeUploadKey(cc, docRef.id, n),
        r2_key: null,
        mime: f.mime,
        size_bytes: f.size_bytes,
        pages: null,
        sha256: f.sha256,
      })),
      page_count: null,
      status: 'UPLOADING',
      error: null,
      engine: null,
      fields: {},
      history: [],
      charge_key: `trade_extract:${docRef.id}:1`,
      request_hash: requestHash,
      shipment_id: input.shipment_id,
      lc_id: input.lc_id,
      lc_check: null,
      confirmed_by: null,
      confirmed_at: null,
      void_reason: null,
      lease_until: null,
      attempts: 0,
      branch_uid: branchUid,
      created_at: nowMs,
      created_by: actor.uid,
      updated_at: nowMs,
      rev: 1,
    });

    t.set(idemRef, {
      schema: 'trade_v1',
      operation: 'trade_doc_create',
      request_hash: requestHash,
      doc_id: docRef.id,
      created_at: nowMs,
      expires_at: nowMs + 30 * 86_400_000,
    });

    return { replay: false, docId: docRef.id };
  });

  if (txRes.replay) {
    const snap = await tradeDocsCol(db, cc).doc(txRes.docId).get();
    if (!snap.exists) {
      throw new TradeDocError('DOC_NOT_FOUND');
    }
    const doc = snap.data();
    if (doc.status === 'UPLOADING') {
      const uploads = [];
      for (let n = 0; n < doc.files.length; n++) {
        const f = doc.files[n];
        try {
          const pre = await deps.store.presignUpload({
            cc,
            docId: txRes.docId,
            n,
            mime: f.mime,
            sizeBytes: f.size_bytes,
          });
          uploads.push({ url: pre.url, headers: pre.headers });
        } catch {
          throw new TradeDocError('STORE_ERROR');
        }
      }
      return { status: 200, body: { doc_id: txRes.docId, uploads } };
    }
    return { status: 200, body: { doc_id: txRes.docId, status: doc.status } };
  }

  const uploads = [];
  for (let n = 0; n < input.files.length; n++) {
    const f = input.files[n];
    try {
      const pre = await deps.store.presignUpload({
        cc,
        docId: txRes.docId,
        n,
        mime: f.mime,
        sizeBytes: f.size_bytes,
      });
      uploads.push({ url: pre.url, headers: pre.headers });
    } catch {
      throw new TradeDocError('STORE_ERROR');
    }
  }

  return { status: 201, body: { doc_id: txRes.docId, uploads } };
}
