import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { isCompanyWide, allowedBranchUids, canSeeDoc } from '@/lib/branch/branchScope';
import type { FilingAgency, FilingKind } from '@/lib/hr/filing/forms';
import type { BatchActor } from '@/lib/hr/filing/batchInput';

export interface BatchReadResult<T = unknown> {
  status: number;
  data?: T;
  error?: string;
  code?: string;
}

export interface ListBatchesOptions {
  kind?: FilingKind;
  agency?: FilingAgency;
  status?: string;
  cursor?: string;
  limit?: number;
}

export interface EventMark {
  event_id: string;
  agency: FilingAgency;
  state: 'OPEN' | 'FILED' | 'RETURNED';
  batch_id: string;
}

export async function getBatch(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  id: string
): Promise<BatchReadResult> {
  const cc = actor.company_code;
  const batchRef = db.collection('Companies').doc(cc).collection('FilingBatches').doc(id);
  const snap = await batchRef.get();

  if (!snap.exists) {
    return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
  }

  const data = snap.data() as Record<string, unknown>;
  const branchSwitchOn = await readBranchSwitch(db, cc);

  // D22: 지점 권한 없으면 403이 아니라 없는 ID와 동일하게 404 반환
  if (!canSeeDoc(actor.userData as never, branchSwitchOn, data, actor.uid)) {
    return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
  }

  return { status: 200, data: { id: snap.id, ...data } };
}

export async function listBatches(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  options: ListBatchesOptions = {}
): Promise<BatchReadResult> {
  const cc = actor.company_code;
  const branchSwitchOn = await readBranchSwitch(db, cc);
  const isLimited = branchSwitchOn && !isCompanyWide(actor.userData as never);
  const pageSize = options.limit && options.limit > 0 && options.limit <= 50 ? options.limit : 50;

  let q = db.collection('Companies').doc(cc).collection('FilingBatches') as FirebaseFirestore.Query;
  if (options.kind) q = q.where('kind', '==', options.kind);
  if (options.agency) q = q.where('agency', '==', options.agency);
  if (options.status) q = q.where('status', '==', options.status);

  if (isLimited) {
    const scope = allowedBranchUids(actor.userData as never);
    if (scope.length === 0) {
      return { status: 200, data: { items: [], total: 0 } };
    }
    q = scopeAdminQuery(q, scope.slice(0, 30));
    const snap = await q.limit(500).get();
    const allDocs = snap.docs.map((d) => ({
      id: d.id,
      created_at: '',
      ...(d.data() as Record<string, unknown>),
    }));

    allDocs.sort((a, b) => {
      const aDate = String(a.created_at || '');
      const bDate = String(b.created_at || '');
      return bDate.localeCompare(aDate);
    });

    const items = allDocs.slice(0, pageSize);
    return { status: 200, data: { items, total: snap.size, truncated: snap.size >= 500 } };
  }

  q = q.orderBy('created_at', 'desc').limit(pageSize);
  const snap = await q.get();
  const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));

  return { status: 200, data: { items, total: snap.size } };
}

export async function eventMarks(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  eventIds: string[]
): Promise<BatchReadResult<EventMark[]>> {
  if (!eventIds || eventIds.length === 0) {
    return { status: 200, data: [] };
  }

  const cc = actor.company_code;
  const branchSwitchOn = await readBranchSwitch(db, cc);
  const isLimited = branchSwitchOn && !isCompanyWide(actor.userData as never);
  const allowed = isLimited ? new Set(allowedBranchUids(actor.userData as never)) : null;
  const targetIdSet = new Set(eventIds);

  let q = db.collection('Companies').doc(cc).collection('FilingReservations') as FirebaseFirestore.Query;
  if (eventIds.length <= 30) {
    q = q.where('event_id', 'in', eventIds);
  }
  if (isLimited && allowed) {
    q = scopeAdminQuery(q, Array.from(allowed).slice(0, 30));
  }

  const snap = await q.limit(1000).get();
  const marks: EventMark[] = [];

  for (const doc of snap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const eid = String(d.event_id || '');
    if (!targetIdSet.has(eid)) continue;
    if (d.kind !== 'ACQ' && d.kind !== 'LOSE') continue;
    if (allowed && (!d.branch_uid || !allowed.has(String(d.branch_uid)))) continue;

    marks.push({
      event_id: eid,
      agency: d.agency as FilingAgency,
      state: d.state as 'OPEN' | 'FILED' | 'RETURNED',
      batch_id: String(d.batch_id || ''),
    });
  }

  return { status: 200, data: marks };
}
