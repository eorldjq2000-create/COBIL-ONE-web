export const EDIT_LOCK_TTL_MS = 45_000;

export interface EditLockEntry {
  companyId: string;
  resourceKey: string;
  memberId: string;
  user_id: string;
  userName: string;
  tabId: string;
  acquiredAt: number;
  updated_at: number;
  expiresAt: number;
}

export interface EditLockResult {
  acquired: boolean;
  lockedByOther: boolean;
  lock: EditLockEntry | null;
  takenOverFrom: { memberId: string; userName: string } | null;
  takenOverBy: string | null;
}

interface LockState {
  locks: Map<string, EditLockEntry>;
  takeovers: Map<string, { byName: string; expiresAt: number }>;
}

const g = globalThis as unknown as { __cobilEditLockState?: LockState };
const store: LockState =
  g.__cobilEditLockState ??
  (g.__cobilEditLockState = {
    locks: new Map(),
    takeovers: new Map(),
  });

function compositeKey(companyId: string, resourceKey: string): string {
  return `${companyId}::${resourceKey}`;
}

function takeoverKey(companyId: string, resourceKey: string, tabId: string): string {
  return `${companyId}::${resourceKey}::${tabId}`;
}

function pruneExpired(now: number): void {
  for (const [k, entry] of store.locks.entries()) {
    if (entry.expiresAt <= now) store.locks.delete(k);
  }
  for (const [k, note] of store.takeovers.entries()) {
    if (note.expiresAt <= now) store.takeovers.delete(k);
  }
}

export function clearAllEditLocksForTest(): void {
  store.locks.clear();
  store.takeovers.clear();
}

export function getEditLock(companyId: string, resourceKey: string, now = Date.now()): EditLockEntry | null {
  pruneExpired(now);
  return store.locks.get(compositeKey(companyId, resourceKey)) ?? null;
}

export interface AcquireEditLockArgs {
  companyId: string;
  resourceKey: string;
  memberId: string;
  user_id: string;
  userName: string;
  tabId: string;
  force?: boolean;
  now?: number;
}

export function acquireEditLock(args: AcquireEditLockArgs): EditLockResult {
  const now = args.now ?? Date.now();
  pruneExpired(now);
  const key = compositeKey(args.companyId, args.resourceKey);
  const existing = store.locks.get(key);
  const sameHolder = Boolean(existing && existing.memberId === args.memberId && existing.tabId === args.tabId);

  if (existing && !sameHolder && !args.force) {
    return { acquired: false, lockedByOther: true, lock: existing, takenOverFrom: null, takenOverBy: null };
  }

  let takenOverFrom: { memberId: string; userName: string } | null = null;
  if (existing && !sameHolder && args.force) {
    takenOverFrom = { memberId: existing.memberId, userName: existing.userName };
    store.takeovers.set(takeoverKey(args.companyId, args.resourceKey, existing.tabId), {
      byName: args.userName,
      expiresAt: now + EDIT_LOCK_TTL_MS,
    });
  }

  store.takeovers.delete(takeoverKey(args.companyId, args.resourceKey, args.tabId));
  const next: EditLockEntry = {
    companyId: args.companyId,
    resourceKey: args.resourceKey,
    memberId: args.memberId,
    user_id: args.user_id,
    userName: args.userName,
    tabId: args.tabId,
    acquiredAt: sameHolder && existing ? existing.acquiredAt : now,
    updated_at: now,
    expiresAt: now + EDIT_LOCK_TTL_MS,
  };
  store.locks.set(key, next);
  return { acquired: true, lockedByOther: false, lock: next, takenOverFrom, takenOverBy: null };
}

export function heartbeatEditLock(args: {
  companyId: string;
  resourceKey: string;
  memberId: string;
  tabId: string;
  now?: number;
}): EditLockResult {
  const now = args.now ?? Date.now();
  pruneExpired(now);
  const key = compositeKey(args.companyId, args.resourceKey);
  const existing = store.locks.get(key);
  const tKey = takeoverKey(args.companyId, args.resourceKey, args.tabId);
  const takeover = store.takeovers.get(tKey);

  if (existing && existing.memberId === args.memberId && existing.tabId === args.tabId) {
    existing.updated_at = now;
    existing.expiresAt = now + EDIT_LOCK_TTL_MS;
    return { acquired: true, lockedByOther: false, lock: existing, takenOverFrom: null, takenOverBy: null };
  }

  if (takeover) {
    store.takeovers.delete(tKey);
    return {
      acquired: false,
      lockedByOther: Boolean(existing),
      lock: existing ?? null,
      takenOverFrom: null,
      takenOverBy: takeover.byName,
    };
  }

  return {
    acquired: false,
    lockedByOther: Boolean(existing),
    lock: existing ?? null,
    takenOverFrom: null,
    takenOverBy: null,
  };
}

export function releaseEditLock(args: {
  companyId: string;
  resourceKey: string;
  memberId: string;
  tabId: string;
  now?: number;
}): boolean {
  const now = args.now ?? Date.now();
  pruneExpired(now);
  const key = compositeKey(args.companyId, args.resourceKey);
  const existing = store.locks.get(key);
  store.takeovers.delete(takeoverKey(args.companyId, args.resourceKey, args.tabId));
  if (!existing) return false;
  if (existing.memberId === args.memberId && existing.tabId === args.tabId) {
    store.locks.delete(key);
    return true;
  }
  return false;
}
