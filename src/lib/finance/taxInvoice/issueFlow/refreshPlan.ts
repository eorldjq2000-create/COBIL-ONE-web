// 상태 조회 결과 → 문서 patch 순수 함수. 전이는 applyProviderState(단조)만 따른다
import { applyProviderState, ALLOWED_ISSUE_STATE_TRANSITIONS, type ProviderStateInput } from '../providerState';
import type { GetInfoResult } from '../provider';

/** 팝빌 상태코드 600 = 발행취소(다른 경로에서 취소된 경우) */
export const POPBILL_CANCELED_STATE = 600;
const REVIEW_GIVE_UP_MS = 7 * 24 * 60 * 60 * 1000;
const WATCHED = ['issue_state', 'nts_status', 'nts_confirm_no', 'reconcile_state', 'reverse_state'] as const;

export const REFRESHABLE_STATES = ['PENDING', 'UNKNOWN', 'UNKNOWN_REVIEW', 'ISSUED'];

/** 크론이 계속 조회해야 하는 문서인가 */
export function syncDue(doc: Record<string, unknown>, nowMs: number): boolean {
  const state = doc.issue_state;
  if (state === 'PENDING' || state === 'UNKNOWN') return true;
  if (state === 'UNKNOWN_REVIEW') {
    const started = typeof doc.issue_started_at_ms === 'number' ? doc.issue_started_at_ms : nowMs;
    return nowMs - started <= REVIEW_GIVE_UP_MS + 24 * 60 * 60 * 1000;
  }
  if (state === 'ISSUED') return doc.nts_status !== 'SUCCESS' && doc.nts_status !== 'FAILED';
  return false;
}

function compact(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[-\s]/g, '') : '';
}

export interface RefreshPatch {
  patch: Record<string, unknown>;
  changed: boolean;
  shouldPromptReissue: boolean;
}

export function patchFromInfo(
  doc: Record<string, unknown>,
  info: Extract<GetInfoResult, { ok: true }>,
  nowMs: number
): RefreshPatch {
  let nextDoc: Record<string, unknown>;
  let shouldPromptReissue = false;
  const extra: Record<string, unknown> = {};

  if (info.notFound) {
    const started = typeof doc.issue_started_at_ms === 'number' ? doc.issue_started_at_ms : nowMs;
    nextDoc = applyProviderState(doc, { notFound: true, elapsedMinutes: Math.max(0, (nowMs - started) / 60000) }).nextDoc;
  } else if (info.state.stateCode === POPBILL_CANCELED_STATE) {
    const cur = typeof doc.issue_state === 'string' ? doc.issue_state : 'PENDING';
    nextDoc = { ...doc };
    if ((ALLOWED_ISSUE_STATE_TRANSITIONS[cur] ?? []).includes('CANCELED')) {
      nextDoc.issue_state = 'CANCELED';
      if (doc.status !== 'CANCELED') extra.status = 'CANCELED';
    }
  } else {
    const s = info.state;
    const known = compact(doc.nts_confirm_no);
    const input: ProviderStateInput = {
      found: true,
      ...(s.ntsStatus ? { ntsStatus: s.ntsStatus } : {}),
      ...(s.ntsConfirmNum ? { ntsConfirmNum: s.ntsConfirmNum } : {}),
      ...(s.reverse ? { reverse: s.reverse } : {}),
      confirmConflict: Boolean(known && s.ntsConfirmNum && known !== compact(s.ntsConfirmNum)),
    };
    const applied = applyProviderState(doc, input);
    nextDoc = applied.nextDoc;
    shouldPromptReissue = applied.flags.shouldPromptReissue;
    if (s.ntsResultCode && s.ntsResultCode !== doc.nts_result_code) extra.nts_result_code = s.ntsResultCode;
  }

  const patch: Record<string, unknown> = { ...extra };
  for (const k of WATCHED) {
    if (nextDoc[k] !== undefined && nextDoc[k] !== doc[k]) patch[k] = nextDoc[k];
  }
  if (patch.nts_confirm_no !== undefined) patch.app_no = patch.nts_confirm_no;
  if (nextDoc.nts_status === 'SUCCESS' && doc.status !== 'SUCCESS' && nextDoc.issue_state !== 'CANCELED') patch.status = 'SUCCESS';

  const due = syncDue({ ...doc, ...patch }, nowMs);
  if (due !== doc.nts_sync_due) patch.nts_sync_due = due;
  const changed = Object.keys(patch).some((k) => k !== 'nts_sync_due');
  return { patch, changed, shouldPromptReissue };
}
