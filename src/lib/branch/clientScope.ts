import {
  getDocs,
  onSnapshot,
  query,
  where,
  type Query,
  type QuerySnapshot,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';

export interface ScopedQueryOptions {
  baseDisjunctions?: number;
  orderBy?: string;
  direction?: 'asc' | 'desc';
  limit?: number;
}

export interface MergedQuerySnapshot<T = DocumentData> {
  docs: any[];
  size: number;
  empty: boolean;
  forEach: (callback: (doc: any, index: number) => void) => void;
}

let currentBranchScope: 'ALL' | string[] = 'ALL';

export function setClientBranchScope(scope: 'ALL' | string[] | null): void {
  currentBranchScope = scope === null ? 'ALL' : scope;
}

export function getClientBranchScope(): 'ALL' | string[] {
  return currentBranchScope;
}

function extractSortValue(doc: any, field: string): any {
  const data = typeof doc.data === 'function' ? doc.data() : doc;
  const val = data?.[field];
  if (val == null) return null;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') return val;
  return String(val);
}

function mergeDocs(allDocs: any[], opts?: ScopedQueryOptions): MergedQuerySnapshot {
  const seen = new Set<string>();
  const uniqueDocs: any[] = [];

  for (const doc of allDocs) {
    const key = doc.ref?.path || doc.id;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueDocs.push(doc);
    }
  }

  if (opts?.orderBy) {
    const field = opts.orderBy;
    const dir = opts.direction === 'desc' ? -1 : 1;
    uniqueDocs.sort((a, b) => {
      const valA = extractSortValue(a, field);
      const valB = extractSortValue(b, field);
      if (valA === valB) return 0;
      if (valA == null) return 1;
      if (valB == null) return -1;
      return (valA < valB ? -1 : 1) * dir;
    });
  }

  const finalDocs =
    typeof opts?.limit === 'number' && opts.limit >= 0
      ? uniqueDocs.slice(0, opts.limit)
      : uniqueDocs;

  return {
    docs: finalDocs,
    size: finalDocs.length,
    empty: finalDocs.length === 0,
    forEach: (callback: (doc: any, index: number) => void) => {
      finalDocs.forEach(callback);
    },
  };
}

function splitChunks(scope: string[], baseDisjunctions: number = 1): string[][] {
  const chunkSize = Math.max(1, Math.floor(30 / baseDisjunctions));
  const chunks: string[][] = [];
  for (let i = 0; i < scope.length; i += chunkSize) {
    chunks.push(scope.slice(i, i + chunkSize));
  }
  return chunks;
}

export async function getScopedDocs<T = DocumentData>(
  q: Query<T>,
  opts?: ScopedQueryOptions
): Promise<QuerySnapshot<T> | MergedQuerySnapshot<T>> {
  if (isLocalInstallMode() || !db) {
    return mergeDocs([], opts);
  }
  const scope = getClientBranchScope();
  if (scope === 'ALL') {
    return getDocs(q);
  }

  const chunks = splitChunks(scope, opts?.baseDisjunctions ?? 1);

  if (chunks.length === 0) {
    return mergeDocs([], opts);
  }

  if (chunks.length === 1) {
    const singleQ = query(q, where('branch_uid', 'in', chunks[0]));
    return getDocs(singleQ);
  }

  const queries = chunks.map((chunk) =>
    query(q, where('branch_uid', 'in', chunk))
  );
  const snapshots = await Promise.all(queries.map((subQ) => getDocs(subQ)));
  const allDocs = snapshots.flatMap((snap) => snap.docs);
  return mergeDocs(allDocs, opts);
}

export function subscribeScoped<T = DocumentData>(
  q: Query<T>,
  onNext: (snapshot: QuerySnapshot<T> | MergedQuerySnapshot<T>) => void,
  onError?: (error: any) => void,
  opts?: ScopedQueryOptions
): Unsubscribe {
  if (isLocalInstallMode() || !db) {
    onNext(mergeDocs([], opts));
    return () => {};
  }
  const scope = getClientBranchScope();
  if (scope === 'ALL') {
    return onSnapshot(q, onNext, onError);
  }

  const chunks = splitChunks(scope, opts?.baseDisjunctions ?? 1);

  if (chunks.length === 0) {
    onNext(mergeDocs([], opts));
    return () => {};
  }

  if (chunks.length === 1) {
    const singleQ = query(q, where('branch_uid', 'in', chunks[0]));
    return onSnapshot(singleQ, onNext, onError);
  }

  const queries = chunks.map((chunk) =>
    query(q, where('branch_uid', 'in', chunk))
  );
  const latestSnaps: (any | null)[] = new Array(queries.length).fill(null);

  const emit = () => {
    const allDocs: any[] = [];
    for (const snap of latestSnaps) {
      if (snap?.docs) {
        allDocs.push(...snap.docs);
      }
    }
    onNext(mergeDocs(allDocs, opts));
  };

  const unsubs = queries.map((subQ, idx) =>
    onSnapshot(
      subQ,
      (snap) => {
        latestSnaps[idx] = snap;
        emit();
      },
      (err) => {
        if (onError) onError(err);
      }
    )
  );

  return () => {
    for (const unsub of unsubs) {
      if (typeof unsub === 'function') {
        unsub();
      }
    }
  };
}
