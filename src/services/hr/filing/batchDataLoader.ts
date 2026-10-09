import type { Firestore } from 'firebase-admin/firestore';
import type { FilingFormDef } from '@/lib/hr/filing/forms';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import { aggregate, type EmployeeYearlyAggregate } from '@/lib/hr/yearEnd/aggregate.logic';

export interface DocumentFingerprint {
  path: string;
  updateTime: string;
}

export interface BatchSourcesResult {
  fingerprints: DocumentFingerprint[];
  events?: InsuranceEvent[];
  statuses?: InsuranceStatus[];
  profile?: HrFilingProfile;
  aggregates?: EmployeeYearlyAggregate[];
  workers?: Array<{ uid: string; employee_name: string }>;
  settlements?: Array<Record<string, unknown>>;
}

function extractFingerprint(snap: any, fallbackPath?: string): DocumentFingerprint {
  const p = snap && snap.ref && snap.ref.path ? snap.ref.path : (fallbackPath || '');
  let ut = '0';
  if (snap && snap.updateTime) {
    if ('toMillis' in snap.updateTime) {
      ut = String(snap.updateTime.toMillis());
    } else {
      ut = String(snap.updateTime);
    }
  } else if (snap && snap.data) {
    const d = snap.data();
    if (d && d.updated_at) ut = String(d.updated_at);
    else if (d && d.created_at) ut = String(d.created_at);
  }
  return { path: p, updateTime: ut };
}

async function getAllInChunks(db: any, refs: any[]): Promise<any[]> {
  if (refs.length === 0) return [];
  const results: any[] = [];
  for (let i = 0; i < refs.length; i += 300) {
    const chunk = refs.slice(i, i + 300);
    const snaps = await db.getAll(...chunk);
    results.push(...snaps);
  }
  return results;
}

export async function loadBatchSources(
  db: Firestore | FirebaseFirestore.Firestore,
  cc: string,
  batch: any,
  form: FilingFormDef
): Promise<BatchSourcesResult> {
  const lines: any[] = batch && batch.lines ? batch.lines : [];
  const fingerprints: DocumentFingerprint[] = [];

  if (form.kind === 'ACQ' || form.kind === 'LOSE') {
    const eventIds = lines.map((l) => l.event_id).filter(Boolean);
    const uids = lines.map((l) => l.uid).filter(Boolean);

    const eventRefs = eventIds.map((id) =>
      db.collection('Companies').doc(cc).collection('InsuranceEvents').doc(id)
    );
    const statusRefs = uids.map((uid) =>
      db.collection('Companies').doc(cc).collection('InsuranceStatuses').doc(uid)
    );
    const profileRef = db.collection('Companies').doc(cc).collection('HrFilingProfile').doc('main');

    const [eventSnaps, statusSnaps, profileSnap] = await Promise.all([
      getAllInChunks(db, eventRefs),
      getAllInChunks(db, statusRefs),
      profileRef.get(),
    ]);

    for (let i = 0; i < eventSnaps.length; i++) {
      fingerprints.push(extractFingerprint(eventSnaps[i], eventRefs[i]?.path));
    }
    for (let i = 0; i < statusSnaps.length; i++) {
      fingerprints.push(extractFingerprint(statusSnaps[i], statusRefs[i]?.path));
    }
    fingerprints.push(extractFingerprint(profileSnap, profileRef.path));

    const events: InsuranceEvent[] = [];
    for (const snap of eventSnaps) {
      if (snap.exists) {
        events.push({ id: snap.id, ...snap.data() } as InsuranceEvent);
      }
    }

    const statuses: InsuranceStatus[] = [];
    for (const snap of statusSnaps) {
      if (snap.exists) {
        statuses.push(snap.data() as InsuranceStatus);
      }
    }

    const profileData = profileSnap.exists ? (profileSnap.data() as HrFilingProfile) : undefined;
    return { fingerprints, events, statuses, profile: profileData };
  }

  if (form.kind === 'WAGE_TOTAL') {
    const year = parseInt(String(batch.period || '').slice(0, 4), 10);
    const payrollSnap = await db
      .collection('Companies')
      .doc(cc)
      .collection('Payrolls')
      .where('month', '>=', `${year}-01`)
      .where('month', '<=', `${year}-12`)
      .get();

    for (const doc of payrollSnap.docs) {
      fingerprints.push(extractFingerprint(doc, doc.ref ? doc.ref.path : ''));
    }

    const payrollDocs = payrollSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    const aggregates = aggregate(payrollDocs, year);
    return { fingerprints, aggregates };
  }

  if (form.kind === 'DAILY_WORK') {
    const workers = lines.map((l) => ({
      uid: String(l.uid || ''),
      employee_name: String(l.employee_name || ''),
    }));
    return { fingerprints: [], workers };
  }

  if (form.kind === 'WITHHOLDING_STATEMENT') {
    const year = parseInt(String(batch.period || '').slice(0, 4), 10);
    const uids = lines.map((l) => l.uid).filter(Boolean);
    const settleRefs = uids.map((uid) =>
      db.collection('Companies').doc(cc).collection('YearEndSettlements').doc(`${year}_${uid}`)
    );

    const settleSnaps = await getAllInChunks(db, settleRefs);
    for (let i = 0; i < settleSnaps.length; i++) {
      fingerprints.push(extractFingerprint(settleSnaps[i], settleRefs[i]?.path));
    }

    const settlements: Array<Record<string, unknown>> = [];
    for (const snap of settleSnaps) {
      if (snap.exists) {
        const d = snap.data();
        if (d && d.state === 'CONFIRMED') {
          settlements.push(d);
        }
      }
    }
    return { fingerprints, settlements };
  }

  return { fingerprints };
}
