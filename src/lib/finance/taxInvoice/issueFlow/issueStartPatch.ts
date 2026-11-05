import { ALLOWED_ISSUE_STATE_TRANSITIONS } from '../providerState';
import { providerLabel, type FlowActor, type FlowDeps } from './types';
import type { IssueStartPlan } from './issuePlan';

/** 발행 결과 반영 가능 여부 — 조회가 먼저 UNKNOWN 으로 바꿨어도 같은 관리번호면 단조 전이 안에서 반영 */
export function canRecord(current: unknown, next: unknown): boolean {
  if (current !== 'PENDING' && current !== 'UNKNOWN' && current !== 'UNKNOWN_REVIEW') return false;
  return (ALLOWED_ISSUE_STATE_TRANSITIONS[current] ?? []).includes(String(next));
}

/** 발행 예약 patch — 관리번호·사본·PENDING 을 먼저 남긴다 */
export function startPatch(deps: FlowDeps, actor: FlowActor, plan: IssueStartPlan, supplier: unknown) {
  return {
    provider: providerLabel(deps.mode),
    provider_env: deps.mode,
    mgt_key: plan.mgtKey,
    mgt_key_type: 'SELL',
    issue_type: plan.isModify ? 'MODIFY' : 'NORMAL',
    issue_state: 'PENDING',
    issue_attempt: plan.attempt,
    issue_started_at_ms: deps.nowMs(),
    issue_started_by: actor.uid,
    issue_window: plan.window,
    issue_error: null,
    write_date: plan.writeDate,
    items: plan.items,
    buyer_snapshot: plan.buyer,
    supplier_snapshot: supplier,
    nts_sync_due: true,
    updated_at: deps.serverTimestamp(),
  };
}

export async function loadIssueHolidays(deps: FlowDeps): Promise<string[]> {
  const year = Number(deps.todayKst().slice(0, 4));
  try {
    return await deps.loadHolidays([year - 1, year]);
  } catch {
    return [];
  }
}
