import { readParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import type { IssueState, TransitionActor } from './parcelIssueTransitions';
import type { IssueResult } from '@/lib/logistics/issue/classifyHttp';

export interface FinalizeBoxActor { uid: string; company_code: string; [key: string]: unknown; }
export interface FinalizeBoxOptions {
  cc: string; issueId: string; result: IssueResult; nowMs: number; preCall?: boolean;
  from?: IssueState[]; transitionActor?: TransitionActor;
  failedExtra?: { was_unknown: true; relookup_at: number; failed_reason?: string; failed_by?: string };
}
export interface FinalizeBoxReturn {
  issue_id: string; state: IssueState; tracking_number?: string;
  error_code?: string; transitioned?: boolean; manual_required?: boolean;
}

export const FIXED_ERROR_MSGS: Record<string, string> = {
  INVALID_INPUT: '입력값이 올바르지 않습니다.', RECIPIENT_INVALID: '수취인 정보가 올바르지 않습니다.',
  VENDOR_REJECTED: '업체에서 발행을 거부했습니다.', PROVIDER_OFF: '공급자 연동이 꺼져 있습니다.',
  BUDGET: '요청 시간 예산이 초과되었습니다.', RATE_LIMITED: '발행 한도를 초과했습니다.',
  INSUFFICIENT_COINS: '코인이 부족합니다.', VENDOR_ERROR: '업체 오류가 발생했습니다.',
};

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
