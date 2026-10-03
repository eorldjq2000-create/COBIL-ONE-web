/* 테스트 전용 가짜 Firestore. Firestore 트랜잭션 규칙을 흉내 낸다:
 * 첫 쓰기 뒤의 get 은 throw, 쓰는 값에 undefined 가 있으면 throw, 트랜잭션이 throw 하면 아무것도 반영하지 않는다 */
export type Store = Record<string, Record<string, unknown>>;
export interface WriteRec { op: 'set' | 'update' | 'delete'; path: string; data?: Record<string, unknown> }

function assertDefined(v: unknown, where: string): void {
  if (v === undefined) throw new Error(`undefined value at ${where}`);
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) assertDefined(x, `${where}.${k}`);
}

export function createFakeDb(seed: Store) {
  const store: Store = JSON.parse(JSON.stringify(seed));
  const writes: WriteRec[] = [];
  let auto = 0;
  const snap = (path: string) => ({ id: path.split('/').pop()!, exists: path in store, data: () => store[path] });
  const ref = (path: string) => ({
    path, id: path.split('/').pop()!, get: async () => snap(path), collection: (n: string) => col(`${path}/${n}`),
  });
  const query = (path: string, filters: Array<[string, string, unknown]>, after: string | null, lim: number) => ({
    where: (f: string, op: string, v: unknown) => query(path, [...filters, [f, op, v]], after, lim),
    orderBy: () => query(path, filters, after, lim),
    startAfter: (c: string) => query(path, filters, c, lim),
    limit: (n: number) => query(path, filters, after, n),
    get: async () => {
      const docs = Object.keys(store)
        .filter((p) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/'))
        .filter((p) => filters.every(([f, op, v]) => {
          const x = store[p][f] as string | number | undefined;
          if (op === '==') return x === v;
          if (x === undefined) return false;
          return op === '>=' ? x >= (v as string | number) : x <= (v as string | number);
        }))
        .sort().filter((p) => after === null || p.split('/').pop()! > after).slice(0, lim).map(snap);
      return { docs, size: docs.length, empty: docs.length === 0 };
    },
  });
  const col = (path: string) => ({
    path,
    doc: (id?: string) => ref(`${path}/${id ?? `AUTO${++auto}`}`),
    where: (f: string, op: string, v: unknown) => query(path, [[f, op, v]], null, 1000),
    orderBy: () => query(path, [], null, 1000),
  });
  const db = {
    collection: (n: string) => col(n),
    runTransaction: async <T>(fn: (t: unknown) => Promise<T>): Promise<T> => {
      const staged: WriteRec[] = [];
      const t = {
        get: async (r: { path: string }) => {
          if (staged.length) throw new Error('Firestore transactions require all reads to be executed before all writes');
          return snap(r.path);
        },
        set: (r: { path: string }, data: Record<string, unknown>) => { assertDefined(data, r.path); staged.push({ op: 'set', path: r.path, data }); },
        update: (r: { path: string }, data: Record<string, unknown>) => { assertDefined(data, r.path); staged.push({ op: 'update', path: r.path, data }); },
        delete: (r: { path: string }) => { staged.push({ op: 'delete', path: r.path }); },
      };
      const out = await fn(t);
      for (const w of staged) {
        if (w.op === 'delete') delete store[w.path];
        else store[w.path] = w.op === 'set' ? { ...w.data } : { ...(store[w.path] ?? {}), ...w.data };
        writes.push(w);
      }
      return out;
    },
  };
  return { db, store, writes };
}

type Fake = ReturnType<typeof createFakeDb>;
const holder: { current: Fake | null } = { current: null };
export const useFake = (seed: Store): Fake => (holder.current = createFakeDb(seed));
/** vi.mock('@/lib/firebaseAdmin') 용 — 테스트마다 useFake 로 바꿔 끼운다 */
export const proxyDb = () => ({
  collection: (n: string) => holder.current!.db.collection(n),
  runTransaction: <T>(fn: (t: unknown) => Promise<T>) => holder.current!.db.runTransaction(fn),
});

export const P = 'Companies/C1/';
export const bankTx = (o: Record<string, unknown> = {}) => ({
  accountId: 'A1', date_ymd: '2026-10-01', amount: 50000, type: 'DEPOSIT', ...o,
});
export const bankJournal = (o: Record<string, unknown> = {}) => ({
  status: 'POSTED', date: '2026-10-01', total_amount: 50000, description: '입금', reconcile_amount_key: '50000',
  created_at: '2026-10-01T00:00:00.000Z',
  lines: [
    { account_code: '103', account_name: '보통예금', debit: 50000, credit: 0, bank_account_id: 'A1' },
    { account_code: '108', account_name: '외상매출금', debit: 0, credit: 50000 },
  ],
  ...o,
});
export const authedAdmin = { status: 200, uid: 'U1', userData: { company_code: 'C1', role: 'admin', branch: 'B1' } };
