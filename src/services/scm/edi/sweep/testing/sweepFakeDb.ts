import { createStrictTx } from '@/lib/billing/testing/strictTx';

function getField(obj: any, p: string): any {
  return !obj || typeof obj !== 'object' ? undefined : p.split('.').reduce((acc, part) => (acc ? acc[part] : undefined), obj);
}
function setField(obj: any, p: string, val: any): void {
  const parts = p.split('.');
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!curr[parts[i]] || typeof curr[parts[i]] !== 'object') curr[parts[i]] = {};
    curr = curr[parts[i]];
  }
  curr[parts[parts.length - 1]] = val;
}
function assertNoUndefined(val: any): void {
  if (val === undefined) throw new Error('undefined write');
  if (val && typeof val === 'object') {
    for (const v of Object.values(val)) assertNoUndefined(v);
  }
}
function buildRef(p: string, db: any): any {
  const parts = p.split('/');
  const parentParent = parts.slice(0, -2).join('/');
  return {
    id: parts[parts.length - 1],
    path: p,
    parent: { id: parts[parts.length - 2], path: parts.slice(0, -1).join('/'), parent: parentParent ? buildRef(parentParent, db) : null },
    collection: (sub: string) => ({ doc: (subId: string) => buildRef(`${p}/${sub}/${subId}`, db) }),
    get: async () => ({ exists: db._docs.has(p), id: parts[parts.length - 1], ref: buildRef(p, db), data: () => structuredClone(db._docs.get(p)) }),
  };
}

export function createSweepDb(initial: Record<string, any>) {
  const docs = new Map<string, any>();
  for (const [k, v] of Object.entries(initial)) docs.set(k, structuredClone(v));
  let afterQueryHook: (() => Promise<void> | void) | null = null;
  const writes: any[] = [];

  const db: any = {
    _docs: docs,
    writes,
    onAfterQuery(cb: () => Promise<void> | void) { afterQueryHook = cb; },
    collection: (coll: string) => ({ doc: (id: string) => buildRef(`${coll}/${id}`, db) }),
    collectionGroup(name: string) {
      let list = Array.from(docs.entries())
        .filter(([p]) => p.split('/').length % 2 === 0 && p.split('/')[p.split('/').length - 2] === name)
        .map(([p, data]) => ({ path: p, data }));
      const q: any = {
        where(f: string, op: string, v: any) {
          list = list.filter((item) => {
            const val = getField(item.data, f);
            if (op === '==') return val === v;
            if (op === '<=') return typeof val === 'number' && typeof v === 'number' && val <= v;
            return false;
          });
          return q;
        },
        orderBy(f: string, dir = 'asc') {
          list.sort((a, b) => {
            const va = getField(a.data, f);
            const vb = getField(b.data, f);
            return dir === 'desc' ? (vb < va ? -1 : 1) : (va < vb ? -1 : 1);
          });
          return q;
        },
        limit(n: number) { list = list.slice(0, n); return q; },
        async get() {
          if (afterQueryHook) await afterQueryHook();
          return {
            docs: list.map((item) => ({
              id: item.path.split('/').pop()!,
              ref: buildRef(item.path, db),
              exists: true,
              data: () => structuredClone(docs.get(item.path)),
            })),
          };
        },
      };
      return q;
    },
    async runTransaction(cb: (tx: any) => Promise<any>) {
      const pending: Array<() => void> = [];
      const txWrites: any[] = [];
      const underlying = {
        get: async (ref: any) => ref.get(),
        update: (ref: any, data: any) => {
          assertNoUndefined(data);
          pending.push(() => {
            const cur = docs.get(ref.path);
            if (cur) for (const [k, v] of Object.entries(data)) setField(cur, k, v);
          });
          txWrites.push({ type: 'update', path: ref.path, data });
        },
        delete: (ref: any) => {
          pending.push(() => docs.delete(ref.path));
          txWrites.push({ type: 'delete', path: ref.path });
        },
        set: (ref: any, data: any) => {
          assertNoUndefined(data);
          pending.push(() => docs.set(ref.path, structuredClone(data)));
          txWrites.push({ type: 'set', path: ref.path, data });
        },
      };
      const res = await cb(createStrictTx(underlying));
      for (const op of pending) op();
      writes.push(...txWrites);
      return res;
    },
  };
  return db;
}
