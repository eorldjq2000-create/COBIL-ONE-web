import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { TradeObjectStore } from '@/lib/trade/adapters/tradeAdapterTypes';
import { TradeDocError, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { resolveTradeAccess, canReadType, canWriteType, isTradeOpen } from '@/lib/trade/tradeAccess';

const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export async function deleteTradeDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  deps: { store: TradeObjectStore; nowMs?: number }
): Promise<{ status: 200; body: { deleted: true; id: string } }> {
  if (!DOC_ID_REGEX.test(docId)) throw new TradeDocError('DOC_NOT_FOUND');
  const cc = actor.userData?.company_code;
  const access = await resolveTradeAccess(db, actor);
  if (!(access.v || access.w)) throw new TradeDocError('FORBIDDEN');
  const open = await isTradeOpen(db, cc);
  if (!open) throw new TradeDocError('NOT_OPEN');

  const docRef = tradeDocsCol(db, cc).doc(docId);
  const snap = await docRef.get();
  if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
  const d = snap.data();

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  if (scope !== 'ALL') {
    const visible = filterByScope([d], scope);
    if (visible.length === 0) throw new TradeDocError('DOC_NOT_FOUND');
  }

  if (!canReadType(access, d.doc_type)) throw new TradeDocError('DOC_NOT_FOUND');
  if (!canWriteType(access, d.doc_type)) throw new TradeDocError('FORBIDDEN');

  const nowMs = deps.nowMs ?? Date.now();

  const txRes = await db.runTransaction(async (t: any) => {
    const s = await t.get(docRef);
    if (!s.exists) return { keys: [], alreadyDeleted: true };
    const cur = s.data();

    if (cur.status === 'EXTRACTING' || cur.status === 'RETRYING') {
      throw new TradeDocError('EXTRACT_IN_PROGRESS');
    }
    if (cur.status === 'CONFIRMED' || cur.status === 'VOID') {
      throw new TradeDocError('INVALID_STATUS');
    }
    if (cur.status === 'UPLOADING') {
      if (cur.lease_until !== null && cur.lease_until !== undefined && cur.lease_until > nowMs) {
        throw new TradeDocError('UPLOAD_IN_PROGRESS');
      }
    } else if (
      cur.status !== 'UPLOADED' &&
      cur.status !== 'EXTRACTED' &&
      cur.status !== 'FAILED' &&
      cur.status !== 'DELETING'
    ) {
      throw new TradeDocError('INVALID_STATUS');
    }

    if (cur.status !== 'DELETING') {
      t.update(docRef, {
        status: 'DELETING',
        lease_until: null,
        updated_at: nowMs,
        rev: (cur.rev || 0) + 1,
      });
    }

    const keys: string[] = [];
    if (Array.isArray(cur.files)) {
      for (const f of cur.files) {
        if (f.upload_key) keys.push(f.upload_key);
        if (f.r2_key) keys.push(f.r2_key);
      }
    }

    return { keys, alreadyDeleted: false };
  });

  if (txRes.alreadyDeleted) {
    return { status: 200, body: { deleted: true, id: docId } };
  }

  let removeErrors = 0;
  for (const k of txRes.keys) {
    try {
      await deps.store.remove(k);
    } catch {
      removeErrors++;
    }
  }
  if (removeErrors > 0) throw new TradeDocError('STORE_ERROR');

  await db.runTransaction(async (t: any) => {
    const s = await t.get(docRef);
    if (s.exists) {
      const cur = s.data();
      if (cur && cur.status === 'DELETING') {
        t.delete(docRef);
      }
    }
  });

  return { status: 200, body: { deleted: true, id: docId } };
}

export async function voidTradeDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  rawBody: unknown,
  deps: { nowMs?: number } = {}
): Promise<{
  status: 200;
  body: { status: 'VOID'; void_reason: string; voided_at: number };
}> {
  const role = actor.userData?.role;
  if (role !== 'master' && role !== 'admin') throw new TradeDocError('FORBIDDEN');
  if (!DOC_ID_REGEX.test(docId)) throw new TradeDocError('DOC_NOT_FOUND');

  const cc = actor.userData?.company_code;
  const open = await isTradeOpen(db, cc);
  if (!open) throw new TradeDocError('NOT_OPEN');

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new TradeDocError('INVALID_INPUT');
  }
  const rawReason = (rawBody as Record<string, unknown>).reason;
  if (typeof rawReason !== 'string') throw new TradeDocError('INVALID_INPUT');
  const reason = rawReason.trim();
  if (reason.length < 1 || reason.length > 200) throw new TradeDocError('INVALID_INPUT');

  const nowMs = deps.nowMs ?? Date.now();

  const res = await db.runTransaction(async (t: any) => {
    const docRef = tradeDocsCol(db, cc).doc(docId);
    const snap = await t.get(docRef);
    if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
    const d = snap.data();
    if (d.status !== 'CONFIRMED') throw new TradeDocError('INVALID_STATUS');

    const shipRef =
      d.shipment_id !== null && d.shipment_id !== undefined && d.doc_type === 'BL'
        ? db.collection('Companies').doc(cc).collection('Shipments').doc(d.shipment_id)
        : null;
    const shipSnap = shipRef ? await t.get(shipRef) : null;

    t.update(docRef, {
      status: 'VOID',
      void_reason: reason,
      voided_by: actor.uid,
      voided_at: nowMs,
      updated_at: nowMs,
      rev: (d.rev || 0) + 1,
    });

    if (shipSnap && shipSnap.exists) {
      const shipData = shipSnap.data();
      if (shipData?.trade_docs?.bl_doc_id === docId) {
        t.set(shipRef, { trade_docs: null }, { merge: true });
      }
    }

    return {
      status: 'VOID' as const,
      void_reason: reason,
      voided_at: nowMs,
    };
  });

  return { status: 200, body: res };
}
