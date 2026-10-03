import { createStrictTx } from './strictTx';

type Store = Map<string, Record<string, any>>;
export interface FakeWrite { type: string; path: string; data?: any }

function setDeep(obj: Record<string, any>, key: string, value: any) {
  const parts = key.split('.');
  let cur = obj;
  for (const p of parts.slice(0, -1)) {
    if (typeof cur[p] !== 'object' || cur[p] === null) cur[p] = {};
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

/** 테스트 전용 인메모리 Firestore. runTransaction 은 엄격 tx(읽기→쓰기 순서 강제)이며 성공 시에만 커밋한다. */
export function createFakeDb(initial: Record<string, Record<string, any>> = {}) {
  const store: Store = new Map(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]));
  const writes: FakeWrite[] = [];

  const snap = (path: string) => ({
    id: path.split('/').pop() as string, exists: store.has(path), data: () => structuredClone(store.get(path)),
  });
  const apply = (type: string, path: string, data: any, merge?: boolean) => {
    if (type === 'create' && store.has(path)) { const e: any = new Error('ALREADY_EXISTS'); e.code = 6; throw e; }
    if (type === 'update' && !store.has(path)) { const e: any = new Error('NOT_FOUND'); e.code = 5; throw e; }
    const cur = type === 'set' && !merge ? {} : { ...(store.get(path) || {}) };
    if (type === 'update') for (const [k, v] of Object.entries(data)) setDeep(cur, k, v);
    else Object.assign(cur, data);
    store.set(path, cur);
  };
  const runQuery = (colPath: string, filters: Array<[string, any]>) => ({
    docs: [...store.keys()]
      .filter((p) => p.startsWith(`${colPath}/`) && !p.slice(colPath.length + 1).includes('/'))
      .filter((p) => filters.every(([f, v]) => store.get(p)?.[f] === v))
      .map(snap),
  });
  const colRef = (colPath: string, filters: Array<[string, any]> = []): any => ({
    _col: colPath, _filters: filters,
    where: (f: string, _op: string, v: any) => colRef(colPath, [...filters, [f, v]]),
    get: async () => runQuery(colPath, filters),
    doc: (id: string) => docRef(`${colPath}/${id}`),
  });
  const docRef = (path: string): any => ({
    _path: path, path, id: path.split('/').pop(),
    get: async () => snap(path),
    set: async (d: any, o?: any) => { writes.push({ type: 'set', path, data: d }); apply('set', path, d, o?.merge); },
    update: async (d: any) => { writes.push({ type: 'update', path, data: d }); apply('update', path, d); },
    create: async (d: any) => { writes.push({ type: 'create', path, data: d }); apply('create', path, d); },
    collection: (name: string) => colRef(`${path}/${name}`),
  });

  const runTransaction = async (cb: (tx: any) => Promise<any>) => {
    const pending: Array<() => void> = [];
    const pendingWrites: FakeWrite[] = [];
    const tx = createStrictTx({
      get: async (r: any) => (r._col ? runQuery(r._col, r._filters) : snap(r._path)),
      set: (r: any, d: any, o?: any) => {
        pendingWrites.push({ type: 'set', path: r._path, data: d });
        pending.push(() => apply('set', r._path, d, o?.merge));
      },
      update: (r: any, d: any) => {
        if (!store.has(r._path)) { const e: any = new Error('NOT_FOUND'); e.code = 5; throw e; }
        pendingWrites.push({ type: 'update', path: r._path, data: d });
        pending.push(() => apply('update', r._path, d));
      },
      create: (r: any, d: any) => {
        pendingWrites.push({ type: 'create', path: r._path, data: d });
        pending.push(() => apply('create', r._path, d));
      },
    });
    const result = await cb(tx);
    pending.forEach((f) => f());
    writes.push(...pendingWrites);
    return result;
  };

  return { collection: (name: string) => colRef(name), runTransaction, store, writes };
}
