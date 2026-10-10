import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { TradeObjectStore } from '@/lib/trade/adapters/tradeAdapterTypes';
import { TRADE_DOC_STATUSES, TradeDocError, tradeDocsCol } from '@/lib/trade/tradeDocModel';
import { resolveTradeAccess, canReadType, isTradeOpen, TradeAccess } from '@/lib/trade/tradeAccess';
import { toDocView, toListItem } from '@/lib/trade/tradeDocView';

const DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const SHIPMENT_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const LC_ID_REGEX = /^[A-Za-z0-9_.~!*'()%-]{1,200}$/;
const CURSOR_REGEX = /^[0-9]{1,16}$/;
const FILE_N_REGEX = /^(0|[1-9][0-9]?)$/;

export async function loadVisibleDoc(
  db: any,
  actor: { uid: string; userData: any },
  docId: string
): Promise<{ cc: string; access: TradeAccess; d: Record<string, any> }> {
  if (!DOC_ID_REGEX.test(docId)) throw new TradeDocError('DOC_NOT_FOUND');
  const cc = actor.userData?.company_code;
  const access = await resolveTradeAccess(db, actor);
  if (!(access.v || access.w)) throw new TradeDocError('FORBIDDEN');
  const open = await isTradeOpen(db, cc);
  if (!open) throw new TradeDocError('NOT_OPEN');

  const snap = await tradeDocsCol(db, cc).doc(docId).get();
  if (!snap.exists) throw new TradeDocError('DOC_NOT_FOUND');
  const d = snap.data();
  if (d.status === 'DELETING') throw new TradeDocError('DOC_NOT_FOUND');

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);
  if (scope !== 'ALL' && filterByScope([d], scope).length === 0) {
    throw new TradeDocError('DOC_NOT_FOUND');
  }

  if (!canReadType(access, d.doc_type)) throw new TradeDocError('DOC_NOT_FOUND');

  return { cc, access, d };
}

export async function getTradeDocument(
  db: any,
  actor: { uid: string; userData: any },
  docId: string
): Promise<{ status: 200; body: Record<string, unknown> }> {
  const { access, d } = await loadVisibleDoc(db, actor, docId);
  return { status: 200, body: toDocView(docId, d, access) };
}

export async function getTradeFileUrl(
  db: any,
  actor: { uid: string; userData: any },
  docId: string,
  nRaw: string,
  deps: { store: TradeObjectStore }
): Promise<{ status: 200; body: { url: string; expires_in: 300; mime: string } }> {
  const { d } = await loadVisibleDoc(db, actor, docId);
  if (!FILE_N_REGEX.test(nRaw)) throw new TradeDocError('DOC_NOT_FOUND');
  const n = Number(nRaw);
  if (!Array.isArray(d.files) || n >= d.files.length) {
    throw new TradeDocError('DOC_NOT_FOUND');
  }
  const file = d.files[n];
  if (!file || file.r2_key === null || file.r2_key === undefined) {
    throw new TradeDocError('INVALID_STATUS');
  }

  const res = await deps.store.presignDownload({
    key: file.r2_key,
    mime: file.mime,
  });
  return {
    status: 200,
    body: { url: res.url, expires_in: 300, mime: file.mime },
  };
}

export interface ListTradeDocumentsQuery {
  status: string | null;
  shipment_id: string | null;
  lc_id: string | null;
  cursor: string | null;
}

export async function listTradeDocuments(
  db: any,
  actor: { uid: string; userData: any },
  q: ListTradeDocumentsQuery
): Promise<{
  status: 200;
  body: { docs: Record<string, unknown>[]; next_cursor: string | null };
}> {
  const cc = actor.userData?.company_code;
  const access = await resolveTradeAccess(db, actor);
  if (!(access.v || access.w)) throw new TradeDocError('FORBIDDEN');
  const open = await isTradeOpen(db, cc);
  if (!open) throw new TradeDocError('NOT_OPEN');

  const filterCount =
    (q.status !== null ? 1 : 0) +
    (q.shipment_id !== null ? 1 : 0) +
    (q.lc_id !== null ? 1 : 0);
  if (filterCount > 1) throw new TradeDocError('INVALID_INPUT');

  if (q.status !== null) {
    if (
      q.status === 'DELETING' ||
      !(TRADE_DOC_STATUSES as readonly string[]).includes(q.status)
    ) {
      throw new TradeDocError('INVALID_INPUT');
    }
  }

  if (q.shipment_id !== null && !SHIPMENT_ID_REGEX.test(q.shipment_id)) {
    throw new TradeDocError('INVALID_INPUT');
  }
  if (q.lc_id !== null && !LC_ID_REGEX.test(q.lc_id)) {
    throw new TradeDocError('INVALID_INPUT');
  }
  if (q.cursor !== null && !CURSOR_REGEX.test(q.cursor)) {
    throw new TradeDocError('INVALID_INPUT');
  }

  let query = tradeDocsCol(db, cc);
  if (q.status !== null) {
    query = query.where('status', '==', q.status);
  } else if (q.shipment_id !== null) {
    query = query.where('shipment_id', '==', q.shipment_id);
  } else if (q.lc_id !== null) {
    query = query.where('lc_id', '==', q.lc_id);
  }

  query = query.orderBy('created_at', 'desc');
  if (q.cursor !== null) {
    query = query.startAfter(Number(q.cursor));
  }
  query = query.limit(50);

  const snap = await query.get();
  const rawDocs = snap.docs;
  const next_cursor =
    rawDocs.length === 50 ? String(rawDocs[49].data().created_at) : null;

  const nonDeleting = rawDocs.filter(
    (docSnap: any) => docSnap.data().status !== 'DELETING'
  );

  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(actor.userData, switchOn);

  const inScope =
    scope === 'ALL'
      ? nonDeleting
      : nonDeleting.filter((docSnap: any) => {
          const data = docSnap.data();
          return filterByScope([data], scope).length > 0;
        });

  const visibleDocs = inScope.filter((docSnap: any) =>
    canReadType(access, docSnap.data().doc_type)
  );

  const items = visibleDocs.map((docSnap: any) =>
    toListItem(docSnap.id, docSnap.data(), access)
  );

  // ponytail: 같은 ms 에 만든 서류 경계에서 1건 빠질 수 있음 — 등록 요청은 사용자 클릭 단위라 드묾
  return {
    status: 200,
    body: {
      docs: items,
      next_cursor,
    },
  };
}
