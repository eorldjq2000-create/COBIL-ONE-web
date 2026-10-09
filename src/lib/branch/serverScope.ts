import type { Firestore } from 'firebase-admin/firestore';
import { normalizeBranchValue } from './branchScope';

export async function readBranchSwitch(
  db: Firestore | FirebaseFirestore.Firestore,
  cc: string
): Promise<boolean> {
  if (!cc) return false;
  try {
    const snap = await db.collection('Companies').doc(cc).get();
    if (!snap?.exists) return false;
    return snap.data()?.branch_isolation === true;
  } catch {
    console.error('[BRANCH_SWITCH] read failed');
    return true;
  }
}

export function scopeAdminQuery<T extends FirebaseFirestore.Query>(
  q: T,
  scope: 'ALL' | string[]
): T {
  if (scope === 'ALL') {
    return q;
  }
  if (Array.isArray(scope)) {
    if (scope.length > 30) {
      throw new Error(`branch scope exceeds 30 items limit (got ${scope.length})`);
    }
    return q.where('branch_uid', 'in', scope) as T;
  }
  return q;
}

export function filterByScope<T extends { branch_uid?: unknown }>(
  docs: T[],
  scope: 'ALL' | string[]
): T[] {
  if (!Array.isArray(docs)) return [];
  if (scope === 'ALL') {
    return [...docs];
  }
  if (!Array.isArray(scope)) {
    return [];
  }
  const allowedSet = new Set(scope);
  return docs.filter((doc) => {
    const val = normalizeBranchValue(doc?.branch_uid);
    return val !== null && allowedSet.has(val);
  });
}

export function applyBranchesParam(
  scope: 'ALL' | string[],
  raw: string | null | undefined
): 'ALL' | string[] {
  if (scope !== 'ALL') {
    return scope;
  }
  if (!raw || typeof raw !== 'string') {
    return 'ALL';
  }
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (parts.length === 0) {
    return 'ALL';
  }
  const deduplicated: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    if (!seen.has(p)) {
      seen.add(p);
      deduplicated.push(p);
      if (deduplicated.length >= 30) {
        break;
      }
    }
  }
  return deduplicated.length > 0 ? deduplicated : 'ALL';
}
