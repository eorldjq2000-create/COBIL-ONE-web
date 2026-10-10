import { readParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import type { IssueState } from './parcelIssueTransitions';

export interface IdemSyncData {
  ref: any;
  siblingIds: string[];
  otherSnaps: any[];
}

export interface WriteIdemSyncParams {
  issueId: string;
  state: IssueState;
  tracking_number?: string;
  error_code?: string;
  waybills?: any[];
  nowMs: number;
}

export async function readIdemSync(
  tx: any,
  db: any,
  cc: string,
  issueData: any,
  issueId: string
): Promise<IdemSyncData> {
  const idemLog = await readParcelIdemLog(tx, db, cc, 'parcel_issue', issueData.op_key);
  const siblingIds: string[] = idemLog.existing?.issue_ids || [];
  const otherSnaps = await Promise.all(
    siblingIds
      .filter((id: string) => id !== issueId)
      .map((id: string) => tx.get(db.collection('Companies').doc(cc).collection('WaybillIssues').doc(id)))
  );
  return {
    ref: idemLog.ref,
    siblingIds,
    otherSnaps,
  };
}

export function writeIdemSync(
  tx: any,
  sync: IdemSyncData,
  params: WriteIdemSyncParams
): void {
  const { issueId, state, tracking_number, error_code, waybills, nowMs } = params;
  const currentDone = state !== 'PENDING';
  const othersDone = sync.otherSnaps.every((s: any) => s.exists && s.data().state !== 'PENDING');
  const allDone = currentDone && othersDone;

  const results = sync.siblingIds.map((id: string) => {
    const isCur = id === issueId;
    const s = isCur ? null : sync.otherSnaps.find((x: any) => x.id === id);
    const d = isCur ? {} : (s?.exists ? s.data() : {});
    const st = isCur ? state : (d.state || 'PENDING');
    const trk = isCur ? tracking_number : d.tracking_number;
    const ec = isCur ? error_code : d.error_code;
    return {
      issue_id: id,
      state: st,
      ...(trk ? { tracking_number: trk } : {}),
      ...(ec ? { error_code: ec } : {}),
    };
  });

  if (sync.ref) {
    tx.set(
      sync.ref,
      {
        state: allDone ? 'DONE' : 'PARTIAL',
        response: {
          results,
          shipment: { waybills: waybills || [] },
        },
        updated_at: nowMs,
      },
      { merge: true }
    );
  }
}
