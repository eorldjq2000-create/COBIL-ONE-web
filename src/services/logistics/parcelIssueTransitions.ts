export type IssueState =
  | 'PENDING'
  | 'ISSUED'
  | 'FAILED'
  | 'UNKNOWN'
  | 'CANCEL_PENDING'
  | 'CANCELED'
  | 'ORPHAN'
  | 'ORPHAN_ACKED';

export type TransitionActor =
  | 'RESERVE'
  | 'FINALIZE'
  | 'RESOLVE'
  | 'MARK_FAILED'
  | 'CANCEL'
  | 'CRON'
  | 'ACK_ORPHAN';

export interface TransitionRule {
  from: IssueState | readonly IssueState[] | null;
  to: IssueState;
  actors: readonly TransitionActor[];
  requiresWasUnknown?: boolean;
}

export interface TransitionContext {
  actor?: TransitionActor;
  was_unknown?: boolean;
}

export interface CounterValues {
  in_flight: number;
  parcel_issue_pending: number;
}

export interface PlanTransitionParams {
  from: IssueState | null;
  to: IssueState;
  counterValues: CounterValues;
  ctx?: TransitionContext;
}

export type PlanTransitionResult =
  | {
      ok: true;
      delta: number;
      next: {
        in_flight: number;
        parcel_issue_pending: number;
      };
    }
  | {
      ok: false;
      code: 'INVALID_TRANSITION';
      current: IssueState | null;
    }
  | {
      ok: false;
      code: 'COUNTER_DRIFT';
    };

export function inFlightWeight(state: IssueState | null | undefined): number {
  if (!state) return 0;
  switch (state) {
    case 'PENDING':
    case 'UNKNOWN':
    case 'CANCEL_PENDING':
    case 'ORPHAN':
      return 1;
    default:
      return 0;
  }
}

export function inFlightDelta(from: IssueState | null | undefined, to: IssueState): number {
  return inFlightWeight(to) - inFlightWeight(from);
}

export const ALLOWED_TRANSITIONS: readonly TransitionRule[] = [
  { from: null, to: 'PENDING', actors: ['RESERVE'] },
  { from: 'PENDING', to: 'ISSUED', actors: ['FINALIZE', 'RESOLVE'] },
  { from: 'PENDING', to: 'FAILED', actors: ['FINALIZE'] },
  { from: 'PENDING', to: 'UNKNOWN', actors: ['FINALIZE'] },
  { from: 'UNKNOWN', to: 'ISSUED', actors: ['RESOLVE'] },
  { from: 'UNKNOWN', to: 'FAILED', actors: ['RESOLVE', 'MARK_FAILED'] },
  { from: 'ISSUED', to: 'CANCEL_PENDING', actors: ['CANCEL'] },
  { from: 'CANCEL_PENDING', to: 'CANCELED', actors: ['CANCEL', 'RESOLVE'] },
  { from: 'CANCEL_PENDING', to: 'ISSUED', actors: ['CANCEL', 'RESOLVE'] },
  { from: ['PENDING', 'UNKNOWN'], to: 'ORPHAN', actors: ['FINALIZE', 'RESOLVE', 'CRON'] },
  { from: 'FAILED', to: 'ORPHAN', actors: ['CRON'], requiresWasUnknown: true },
  { from: 'ORPHAN', to: 'CANCELED', actors: ['CRON'] },
  { from: 'ORPHAN', to: 'ORPHAN_ACKED', actors: ['ACK_ORPHAN'] },
];

export function canTransition(
  from: IssueState | null,
  to: IssueState,
  ctx?: TransitionContext
): boolean {
  for (const rule of ALLOWED_TRANSITIONS) {
    const matchesFrom = Array.isArray(rule.from)
      ? rule.from.includes(from as IssueState)
      : rule.from === from;

    if (!matchesFrom || rule.to !== to) {
      continue;
    }

    if (rule.requiresWasUnknown && ctx?.was_unknown !== true) {
      return false;
    }

    if (ctx?.actor && !rule.actors.includes(ctx.actor)) {
      return false;
    }

    return true;
  }
  return false;
}

export function planTransition(params: PlanTransitionParams): PlanTransitionResult {
  const { from, to, counterValues, ctx } = params;

  if (!canTransition(from, to, ctx)) {
    return { ok: false, code: 'INVALID_TRANSITION', current: from };
  }

  const delta = inFlightDelta(from, to);
  const nextInFlight = counterValues.in_flight + delta;
  const nextPending = counterValues.parcel_issue_pending + delta;

  if (nextInFlight < 0 || nextPending < 0) {
    return { ok: false, code: 'COUNTER_DRIFT' };
  }

  return {
    ok: true,
    delta,
    next: {
      in_flight: nextInFlight,
      parcel_issue_pending: nextPending,
    },
  };
}
