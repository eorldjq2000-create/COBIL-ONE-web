import crypto from 'crypto';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { withLotMismatchMark } from '@/lib/inventory/lots/lotMismatch';
import { logAuditAction } from '@/utils/auditLogger';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

function sortKeys(obj: any): any {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sortKeys);
  const sorted: Record<string, any> = {};
  for (const k of Object.keys(obj).sort()) {
    if (k === 'idem_key') continue;
    sorted[k] = sortKeys(obj[k]);
  }
  return sorted;
}

export function requestHash(
  body: unknown,
  opOrContext?: string | { op?: string; lotId?: string },
  targetLotId?: string
): string {
  let op = '';
  let lotId = '';
  if (typeof opOrContext === 'string') {
    op = opOrContext;
    lotId = targetLotId || '';
  } else if (opOrContext && typeof opOrContext === 'object') {
    op = opOrContext.op || '';
    lotId = opOrContext.lotId || '';
  }
  const meta: Record<string, string> = {};
  if (op) meta.op = op;
  if (lotId) meta.lotId = lotId;
  const canonical = JSON.stringify({
    ...(Object.keys(meta).length > 0 ? { _meta: meta } : {}),
    _body: sortKeys(body),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export async function readMoveKey(
  tx: any,
  db: any,
  cc: string,
  op: string,
  idemKey: string,
  hash: string
): Promise<{ replay: true; result: any } | { replay: false; ref: any }> {
  const ref = db.collection('Companies').doc(cc).collection('LotMoveKeys').doc(idemKey);
  const snap = await tx.get(ref);
  if (snap?.exists) {
    const stored = snap.data() || {};
    if (stored.op === op && stored.request_hash === hash) {
      return { replay: true, result: stored.result };
    }
    throw new LotGuardError('IDEMPOTENCY_CONFLICT', 409);
  }
  return { replay: false, ref };
}

export function writeMoveKey(
  tx: any,
  ref: any,
  op: string,
  hash: string,
  result: any,
  nowMs: number
): void {
  tx.set(ref, {
    op,
    request_hash: hash,
    result,
    created_at: new Date(nowMs),
  });
}

export async function loadItem(
  tx: any,
  db: any,
  cc: string,
  listId: string,
  itemId: string
): Promise<{ itemRef: any; item: any }> {
  const itemRef = db
    .collection('Companies')
    .doc(cc)
    .collection('Lists')
    .doc(listId)
    .collection('Items')
    .doc(itemId);
  const snap = await tx.get(itemRef);
  if (!snap || snap.exists === false) {
    throw new LotGuardError('ITEM_NOT_FOUND', 404);
  }
  const item = snap.data() || {};
  if (item.company_code && item.company_code !== cc) {
    throw new LotGuardError('ITEM_NOT_FOUND', 404);
  }
  return { itemRef, item };
}

export async function runLotWork<T>(
  db: any,
  cc: string,
  fn: (tx: any, mark: (listId: string, itemId: string) => void) => Promise<T>
): Promise<T> {
  const mismatchCtx: { db: any; cc: string; listId: string; itemId: string } = {
    db,
    cc,
    listId: '',
    itemId: '',
  };
  const mark = (listId: string, itemId: string) => {
    mismatchCtx.listId = listId;
    mismatchCtx.itemId = itemId;
  };
  return await withLotMismatchMark(
    () => db.runTransaction((tx: any) => fn(tx, mark)),
    mismatchCtx
  );
}

export function auditLot(
  tx: any,
  db: any,
  actor: LotWorkActor,
  module: string,
  documentId: string,
  before: any,
  after: any
): void {
  logAuditAction(tx, db, {
    company_code: actor.company_code,
    branchCode: actor.branch_code || 'HQ',
    uid: actor.uid,
    name: actor.name || 'Admin',
    rank: actor.rank || actor.role,
    module,
    action: 'UPDATE',
    documentId,
    beforeData: before,
    afterData: after,
  });
}
