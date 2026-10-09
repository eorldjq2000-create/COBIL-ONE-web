export interface SourceBudgetEntry {
  fails: number;
  window_start: number;
  until?: number;
  n: number;
  last_attempt_at?: number;
}

export interface LoginLockState {
  sources?: Record<string, SourceBudgetEntry>;
  nd_fails?: number;
  nd_window_start?: number;
  nd_locked_until?: number;
  nd_lock_count?: number;
  last_lock_at?: number;
}

export interface LoginBudgetCheckResult {
  allowed: boolean;
  waitMs: number;
  reason?: 'SOURCE_THROTTLED' | 'ACCOUNT_LOCKED';
  newState: LoginLockState;
}

export interface LoginFailureResult {
  newState: LoginLockState;
  waitMs: number;
  accountLocked: boolean;
  sourceThrottled: boolean;
}

const SOURCE_WINDOW_MS = 15 * 60_000;
const IP_FAIL_BUDGET = 5;
const NET_FAIL_BUDGET = 10;
const SOURCE_BASE_DELAY_MS = 60_000;
const SOURCE_MAX_DELAY_MS = 3_600_000;
const ND_FAIL_LIMIT = 20;
const ND_BASE_LOCK_MS = 60_000;
const ND_MAX_LOCK_MS = 1_800_000;
const ND_LOCK_RESET_MS = 24 * 3_600_000;
const MAX_SOURCES_MAP_SIZE = 50;

function pruneSources(sources: Record<string, SourceBudgetEntry>, nowMs: number) {
  const active: Record<string, SourceBudgetEntry> = {};
  for (const [k, v] of Object.entries(sources)) {
    if ((v.until && v.until > nowMs) || nowMs - v.window_start < SOURCE_WINDOW_MS) {
      active[k] = v;
    }
  }
  const entries = Object.entries(active);
  if (entries.length <= MAX_SOURCES_MAP_SIZE) return active;
  entries.sort((a, b) => (b[1].last_attempt_at ?? 0) - (a[1].last_attempt_at ?? 0));
  return Object.fromEntries(entries.slice(0, MAX_SOURCES_MAP_SIZE));
}

export function checkLoginBudget(
  state: LoginLockState,
  sourceKeys: string | string[],
  isKnownDevice: boolean,
  nowMs: number
): LoginBudgetCheckResult {
  const keys = Array.isArray(sourceKeys) ? sourceKeys : [sourceKeys];
  const sources = state.sources ?? {};
  let maxSourceWaitMs = 0;

  for (const k of keys) {
    const entry = sources[k];
    if (entry?.until && entry.until > nowMs) {
      const wait = entry.until - nowMs;
      if (wait > maxSourceWaitMs) maxSourceWaitMs = wait;
    }
  }

  if (maxSourceWaitMs > 0) {
    return { allowed: false, waitMs: maxSourceWaitMs, reason: 'SOURCE_THROTTLED', newState: state };
  }

  if (!isKnownDevice && state.nd_locked_until && state.nd_locked_until > nowMs) {
    return {
      allowed: false,
      waitMs: state.nd_locked_until - nowMs,
      reason: 'ACCOUNT_LOCKED',
      newState: state,
    };
  }

  return { allowed: true, waitMs: 0, newState: state };
}

export function recordLoginFailure(
  state: LoginLockState,
  sourceKeys: string | string[],
  isKnownDevice: boolean,
  nowMs: number
): LoginFailureResult {
  const keys = Array.isArray(sourceKeys) ? sourceKeys : [sourceKeys];
  const nextSources = { ...(state.sources ?? {}) };
  let maxWaitMs = 0;
  let sourceThrottled = false;
  let canContribute = !isKnownDevice;

  for (const k of keys) {
    let e = nextSources[k];
    if (!e || nowMs - e.window_start >= SOURCE_WINDOW_MS) {
      e = { fails: 0, window_start: nowMs, n: 0 };
    } else {
      e = { ...e };
    }
    e.fails += 1;
    e.last_attempt_at = nowMs;
    const threshold = k.startsWith('net:') ? NET_FAIL_BUDGET : IP_FAIL_BUDGET;

    if (e.fails > threshold) canContribute = false;

    if (e.fails >= threshold) {
      e.n += 1;
      const delay = Math.min(SOURCE_BASE_DELAY_MS * Math.pow(2, e.n - 1), SOURCE_MAX_DELAY_MS);
      e.until = nowMs + delay;
      sourceThrottled = true;
      if (delay > maxWaitMs) maxWaitMs = delay;
    }
    nextSources[k] = e;
  }

  const prunedSources = Object.keys(nextSources).length > MAX_SOURCES_MAP_SIZE
    ? pruneSources(nextSources, nowMs)
    : nextSources;

  let ndFails = state.nd_fails ?? 0;
  let ndWindowStart = state.nd_window_start ?? nowMs;
  let ndLockCount = state.nd_lock_count ?? 0;
  let ndLockedUntil = state.nd_locked_until;
  let lastLockAt = state.last_lock_at;
  let accountLocked = false;

  if (canContribute) {
    if (!state.nd_window_start || nowMs - state.nd_window_start >= SOURCE_WINDOW_MS) {
      ndWindowStart = nowMs;
      ndFails = 0;
    }
    ndFails += 1;
    if (ndFails >= ND_FAIL_LIMIT) {
      accountLocked = true;
      ndLockCount += 1;
      const lockDelay = Math.min(ND_BASE_LOCK_MS * Math.pow(2, ndLockCount - 1), ND_MAX_LOCK_MS);
      ndLockedUntil = nowMs + lockDelay;
      ndFails = 0;
      lastLockAt = nowMs;
      if (lockDelay > maxWaitMs) maxWaitMs = lockDelay;
    }
  }

  return {
    newState: {
      ...state,
      sources: prunedSources,
      nd_fails: ndFails,
      nd_window_start: ndWindowStart,
      nd_lock_count: ndLockCount,
      nd_locked_until: ndLockedUntil,
      last_lock_at: lastLockAt,
    },
    waitMs: maxWaitMs,
    accountLocked,
    sourceThrottled,
  };
}

export function recordLoginSuccess(
  state: LoginLockState,
  sourceKeys: string | string[],
  nowMs: number
): { newState: LoginLockState } {
  const keys = Array.isArray(sourceKeys) ? sourceKeys : [sourceKeys];
  const nextSources = { ...(state.sources ?? {}) };
  for (const k of keys) delete nextSources[k];

  let ndLockCount = state.nd_lock_count ?? 0;
  if (!state.last_lock_at || nowMs - state.last_lock_at >= ND_LOCK_RESET_MS) {
    ndLockCount = 0;
  }

  return {
    newState: {
      ...state,
      sources: nextSources,
      nd_fails: 0,
      nd_lock_count: ndLockCount,
    },
  };
}
