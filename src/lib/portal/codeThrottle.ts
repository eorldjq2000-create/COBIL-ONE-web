export interface AttempterEntry {
  fails: number;
  until?: number;
  last_attempt_at?: number;
}

export interface CodeThrottleState {
  code_attempters?: Record<string, AttempterEntry>;
  code_fail_total?: number;
  code_cooldown_until?: number;
  code_cooldown_count?: number;
}

export interface CodeAttemptCheckResult {
  allowed: boolean;
  waitMs: number;
  reason?: 'ATTEMPTER_THROTTLED' | 'INVITE_COOLDOWN';
  newState: CodeThrottleState;
}

export interface CodeFailureResult {
  newState: CodeThrottleState;
  waitMs: number;
  cooldownTriggered: boolean;
}

export interface CodeSuccessResult {
  newState: CodeThrottleState;
}

const ATTOMPTER_BASE_DELAY_MS = 30_000;
const ATTOMPTER_MAX_DELAY_MS = 3_600_000;
const INVITE_FAIL_TOTAL_LIMIT = 20;
const INVITE_BASE_COOLDOWN_MS = 15 * 60_000;
const INVITE_MAX_COOLDOWN_MS = 24 * 3_600_000;
const MAX_ATTEMPTERS_MAP_SIZE = 50;

function pruneAttempters(
  map: Record<string, AttempterEntry>,
  nowMs: number
): Record<string, AttempterEntry> {
  const result: Record<string, AttempterEntry> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v.until && v.until > nowMs) {
      result[k] = v;
    }
  }
  const entries = Object.entries(result);
  if (entries.length <= MAX_ATTEMPTERS_MAP_SIZE) {
    return result;
  }
  entries.sort((a, b) => (b[1].last_attempt_at ?? 0) - (a[1].last_attempt_at ?? 0));
  const trimmed: Record<string, AttempterEntry> = {};
  for (let i = 0; i < MAX_ATTEMPTERS_MAP_SIZE; i++) {
    trimmed[entries[i][0]] = entries[i][1];
  }
  return trimmed;
}

export function checkCodeAttempt(
  state: CodeThrottleState,
  attempterKey: string | string[],
  nowMs: number
): CodeAttemptCheckResult {
  if (state.code_cooldown_until && state.code_cooldown_until > nowMs) {
    return {
      allowed: false,
      waitMs: state.code_cooldown_until - nowMs,
      reason: 'INVITE_COOLDOWN',
      newState: state,
    };
  }

  const keys = Array.isArray(attempterKey) ? attempterKey : [attempterKey];
  const attempters = state.code_attempters ?? {};
  let maxWaitMs = 0;

  for (const k of keys) {
    const entry = attempters[k];
    if (entry?.until && entry.until > nowMs) {
      const wait = entry.until - nowMs;
      if (wait > maxWaitMs) maxWaitMs = wait;
    }
  }

  if (maxWaitMs > 0) {
    return {
      allowed: false,
      waitMs: maxWaitMs,
      reason: 'ATTEMPTER_THROTTLED',
      newState: state,
    };
  }

  return {
    allowed: true,
    waitMs: 0,
    newState: state,
  };
}

export function recordCodeFailure(
  state: CodeThrottleState,
  attempterKey: string | string[],
  nowMs: number
): CodeFailureResult {
  const keys = Array.isArray(attempterKey) ? attempterKey : [attempterKey];
  const nextAttempters = { ...(state.code_attempters ?? {}) };
  let maxWaitMs = 0;

  for (const k of keys) {
    const prev = nextAttempters[k] ?? { fails: 0 };
    const fails = prev.fails + 1;
    let until: number | undefined;

    if (fails >= 3) {
      const delay = Math.min(
        ATTOMPTER_BASE_DELAY_MS * Math.pow(2, fails - 3),
        ATTOMPTER_MAX_DELAY_MS
      );
      until = nowMs + delay;
      if (delay > maxWaitMs) maxWaitMs = delay;
    }

    nextAttempters[k] = { fails, until, last_attempt_at: nowMs };
  }

  const prunedAttempters =
    Object.keys(nextAttempters).length > MAX_ATTEMPTERS_MAP_SIZE
      ? pruneAttempters(nextAttempters, nowMs)
      : nextAttempters;

  const prevFailTotal = state.code_fail_total ?? 0;
  const nextFailTotal = prevFailTotal + 1;
  let cooldownTriggered = false;
  let cooldownCount = state.code_cooldown_count ?? 0;
  let cooldownUntil = state.code_cooldown_until;
  let finalFailTotal = nextFailTotal;

  if (nextFailTotal >= INVITE_FAIL_TOTAL_LIMIT) {
    cooldownTriggered = true;
    cooldownCount += 1;
    const cooldownDelay = Math.min(
      INVITE_BASE_COOLDOWN_MS * Math.pow(2, cooldownCount - 1),
      INVITE_MAX_COOLDOWN_MS
    );
    cooldownUntil = nowMs + cooldownDelay;
    finalFailTotal = 0;
    if (cooldownDelay > maxWaitMs) maxWaitMs = cooldownDelay;
  }

  const newState: CodeThrottleState = {
    ...state,
    code_attempters: prunedAttempters,
    code_fail_total: finalFailTotal,
    code_cooldown_count: cooldownCount,
    code_cooldown_until: cooldownUntil,
  };

  return { newState, waitMs: maxWaitMs, cooldownTriggered };
}

export function recordCodeSuccess(
  state: CodeThrottleState,
  attempterKey: string | string[]
): CodeSuccessResult {
  const keys = Array.isArray(attempterKey) ? attempterKey : [attempterKey];
  const nextAttempters = { ...(state.code_attempters ?? {}) };

  for (const k of keys) {
    delete nextAttempters[k];
  }

  return {
    newState: {
      ...state,
      code_attempters: nextAttempters,
    },
  };
}
