import { createDispatchFakeDb } from './dispatchFakeDb';

export interface FreightFakeQueryFilter {
  field: string;
  op: '==' | '>=' | '<';
  value: any;
}

export interface FreightFakeOrderBy {
  field: string;
  dir: 'asc' | 'desc';
}

function normalizeVal(v: any): any {
  if (v instanceof Date) return v.getTime();
  if (v && typeof v.toMillis === 'function') return v.toMillis();
  if (v && typeof v.toDate === 'function') return v.toDate().getTime();
  return v;
}

function matchesFilter(docData: any, f: FreightFakeQueryFilter): boolean {
  const act = normalizeVal(docData?.[f.field]);
  const exp = normalizeVal(f.value);
  if (f.op === '==') return act === exp;
  if (f.op === '>=') return act !== undefined && act !== null && act >= exp;
  if (f.op === '<') return act !== undefined && act !== null && act < exp;
  return false;
}

function compareDocs(a: any, b: any, orderBys: FreightFakeOrderBy[]): number {
  for (const ob of orderBys) {
    const valA = normalizeVal(a?.[ob.field]);
    const valB = normalizeVal(b?.[ob.field]);
    if (valA === valB) continue;
    if (valA === undefined || valA === null) return ob.dir === 'asc' ? 1 : -1;
    if (valB === undefined || valB === null) return ob.dir === 'asc' ? -1 : 1;
    if (valA < valB) return ob.dir === 'asc' ? -1 : 1;
    if (valA > valB) return ob.dir === 'asc' ? 1 : -1;
  }
  return 0;
}

function executeQuery(
  colPath: string,
  filters: FreightFakeQueryFilter[],
  orderBys: FreightFakeOrderBy[],
  limitCount: number | null,
  store: Map<string, any>,
  createDocRef: (path: string) => any
) {
  const prefix = `${colPath}/`;
  const matched: Array<{ id: string; ref: any; data: () => any; exists: boolean }> = [];

  for (const [key, val] of store.entries()) {
    if (!key.startsWith(prefix)) continue;
    const remainder = key.slice(prefix.length);
    if (remainder.includes('/')) continue;

    let ok = true;
    for (const f of filters) {
      if (!matchesFilter(val, f)) {
        ok = false;
        break;
      }
    }
    if (ok) {
      matched.push({
        id: remainder,
        ref: createDocRef(key),
        data: () => structuredClone(val),
        exists: true,
      });
    }
  }

  if (orderBys.length > 0) {
    matched.sort((a, b) => compareDocs(a.data(), b.data(), orderBys));
  }

  const finalDocs = limitCount != null ? matched.slice(0, limitCount) : matched;
  return { docs: finalDocs, size: finalDocs.length, empty: finalDocs.length === 0 };
}

function getRawDoc(rawDb: any, path: string): any {
  const parts = path.split('/');
  let ref: any = rawDb.collection(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    ref = i % 2 === 1 ? ref.doc(parts[i]) : ref.collection(parts[i]);
  }
  return ref;
}

export function createFreightFakeDb(initial: Record<string, any> = {}) {
  const rawDb = createDispatchFakeDb(initial);
  const store = rawDb.store;
  let autoId = 0;

  const createQuery = (
    colPath: string,
    filters: FreightFakeQueryFilter[] = [],
    orderBys: FreightFakeOrderBy[] = [],
    limitCount: number | null = null
  ): any => ({
    isQuery: true,
    colPath,
    filters,
    orderBys,
    limitCount,
    where: (field: string, op: '==' | '>=' | '<', value: any) =>
      createQuery(colPath, [...filters, { field, op, value }], orderBys, limitCount),
    orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
      createQuery(colPath, filters, [...orderBys, { field, dir }], limitCount),
    limit: (n: number) =>
      createQuery(colPath, filters, orderBys, n),
    get: async () => executeQuery(colPath, filters, orderBys, limitCount, store, createDocRef),
  });

  const createColRef = (colPath: string): any => {
    const q = createQuery(colPath);
    return {
      path: colPath,
      isQuery: true,
      doc: (id?: string) => createDocRef(`${colPath}/${id || `auto_${++autoId}`}`),
      where: q.where,
      orderBy: q.orderBy,
      limit: q.limit,
      get: q.get,
    };
  };

  const createDocRef = (path: string): any => {
    const raw = getRawDoc(rawDb, path);
    return {
      id: raw.id,
      path: raw.path,
      get: raw.get,
      collection: (subName: string) => createColRef(`${path}/${subName}`),
      set: raw.set,
      update: raw.update,
      create: raw.create,
      delete: raw.delete,
    };
  };

  const runTransaction = async <T>(cb: (tx: any) => Promise<T>): Promise<T> => {
    return rawDb.runTransaction(async (strictTx: any) => {
      const wrappedTx = {
        get: async (refOrQuery: any) => {
          if (refOrQuery?.isQuery === true) {
            await strictTx.get({ path: '__dummy_read_probe__' });
            return executeQuery(
              refOrQuery.colPath,
              refOrQuery.filters,
              refOrQuery.orderBys,
              refOrQuery.limitCount,
              store,
              createDocRef
            );
          }
          return await strictTx.get(refOrQuery);
        },
        set: (ref: any, data: any, options?: any) => strictTx.set(ref, data, options),
        update: (ref: any, data: any) => strictTx.update(ref, data),
        create: (ref: any, data: any) => strictTx.create(ref, data),
        delete: (ref: any) => strictTx.delete(ref),
      };
      return await cb(wrappedTx);
    });
  };

  return {
    collection: (name: string) => createColRef(name),
    doc: (path: string) => createDocRef(path),
    runTransaction,
    store: rawDb.store,
    writes: rawDb.writes,
  };
}
