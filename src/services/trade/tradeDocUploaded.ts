import { TradeObjectStore } from '@/lib/trade/adapters/tradeAdapterTypes';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { TradeDocError, tradeDocsCol, TRADE_LEASE_MS } from '@/lib/trade/tradeDocModel';
import { resolveTradeAccess, canReadType, canWriteType, isTradeOpen } from '@/lib/trade/tradeAccess';
import { verifyAndPromoteFiles } from './tradeUploadVerify';
import { estimateTradeCharge } from './tradeEstimate';

const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export interface ConfirmUploadedResult {
  status: 200;
  body: {
    status: 'UPLOADED';
    page_count: number;
    estimated_coins: number;
    free_trial_left: number;
  };
}

export async function confirmUploaded(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  deps: { store: TradeObjectStore; nowMs?: number }
): Promise<ConfirmUploadedResult> {
  if (!DOC_ID_REGEX.test(docId)) throw new TradeDocError('DOC_NOT_FOUND');

  const cc = actor.userData?.company_code;
  const access = await resolveTradeAccess(db, actor);
  if (!(await isTradeOpen(db, cc))) throw new TradeDocError('NOT_OPEN');

  const docRef = tradeDocsCol(db, cc).doc(docId);
  const docSnap = await docRef.get();
  if (!docSnap.exists) throw new TradeDocError('DOC_NOT_FOUND');
  const doc = docSnap.data();

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  if (scope !== 'ALL' && filterByScope([doc], scope).length === 0) {
    throw new TradeDocError('DOC_NOT_FOUND');
  }

  if (!canReadType(access, doc.doc_type)) throw new TradeDocError('DOC_NOT_FOUND');
  if (!canWriteType(access, doc.doc_type)) throw new TradeDocError('FORBIDDEN');

  if (doc.status === 'UPLOADED') {
    const est = await estimateTradeCharge(db, cc, doc.page_count ?? 1);
    return {
      status: 200,
      body: { status: 'UPLOADED', page_count: doc.page_count, estimated_coins: est.estimated_coins, free_trial_left: est.free_trial_left },
    };
  }

  if (doc.status !== 'UPLOADING') throw new TradeDocError('INVALID_STATUS');

  const nowMs = deps.nowMs ?? Date.now();
  const leaseUntil = nowMs + TRADE_LEASE_MS.upload;

  const leaseToken = await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
    const cur = snap.data();
    if (cur.status !== 'UPLOADING') throw new TradeDocError('INVALID_STATUS');
    if (cur.lease_until !== null && cur.lease_until > nowMs) {
      throw new TradeDocError('UPLOAD_IN_PROGRESS');
    }
    t.set(docRef, { lease_until: leaseUntil, updated_at: nowMs }, { merge: true });
    return leaseUntil;
  });

  let verified;
  try {
    verified = await verifyAndPromoteFiles(deps.store, cc, docId, doc.files);
  } catch (err) {
    if (err instanceof TradeDocError && err.code === 'UPLOAD_MISSING') {
      await db.runTransaction(async (t: any) => {
        const snap = await t.get(docRef);
        if (snap.exists && snap.data().lease_until === leaseToken) {
          t.set(docRef, { lease_until: null, updated_at: deps.nowMs ?? Date.now() }, { merge: true });
        }
      });
      throw err;
    }

    for (const f of doc.files) {
      if (f.upload_key) {
        try { await deps.store.remove(f.upload_key); } catch { console.error('[trade] cleanup failed'); }
      }
      if (f.r2_key) {
        try { await deps.store.remove(f.r2_key); } catch { console.error('[trade] cleanup failed'); }
      }
    }

    const errCode = err instanceof TradeDocError ? err.code : 'STORE_ERROR';
    const failNow = deps.nowMs ?? Date.now();
    await db.runTransaction(async (t: any) => {
      const snap = await t.get(docRef);
      if (!snap.exists) return;
      const cur = snap.data();
      if (cur.status === 'UPLOADING' && cur.lease_until === leaseToken) {
        t.set(docRef, { status: 'FAILED', error: { code: errCode }, lease_until: null, updated_at: failNow, rev: (cur.rev ?? 1) + 1 }, { merge: true });
      }
    });

    throw err instanceof TradeDocError ? err : new TradeDocError('STORE_ERROR');
  }

  const successNow = deps.nowMs ?? Date.now();
  let writtenPageCount = 0;
  let leaseLost = false;

  await db.runTransaction(async (t: any) => {
    const snap = await t.get(docRef);
    if (!snap.exists) { leaseLost = true; return; }
    const cur = snap.data();
    if (cur.status !== 'UPLOADING' || cur.lease_until !== leaseToken) { leaseLost = true; return; }
    writtenPageCount = verified.pageCount;
    t.set(docRef, { status: 'UPLOADED', files: verified.files, page_count: verified.pageCount, lease_until: null, updated_at: successNow, rev: (cur.rev ?? 1) + 1 }, { merge: true });
  });

  if (leaseLost) {
    for (const f of verified.files) {
      if (f.r2_key) {
        try { await deps.store.remove(f.r2_key); } catch { console.error('[trade] cleanup failed'); }
      }
    }
    throw new TradeDocError('LEASE_LOST');
  }

  const estimate = await estimateTradeCharge(db, cc, writtenPageCount);
  return {
    status: 200,
    body: { status: 'UPLOADED', page_count: writtenPageCount, estimated_coins: estimate.estimated_coins, free_trial_left: estimate.free_trial_left },
  };
}
