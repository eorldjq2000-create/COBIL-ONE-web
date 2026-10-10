import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { assertNoUndefined } from '@/services/logistics/testing/parcelStrictDb';

export interface FakeDbWrite {
  type: 'set' | 'update' | 'create' | 'delete';
  path: string;
  data?: any;
}

export function createDispatchFakeDb(initial: Record<string, any> = {}) {
  const store = new Map<string, any>(
    Object.entries(initial).map(([k, v]) => [k, structuredClone(v)])
  );
  const writes: FakeDbWrite[] = [];
  let autoIdCounter = 0;
  let queue: Promise<any> = Promise.resolve();

  const createDocRef = (path: string): any => {
    const id = path.split('/').pop() as string;
    return {
      id,
      path,
      get: async () => {
        const exists = store.has(path);
        const val = store.get(path);
        return {
          id,
          exists,
          data: () => (exists ? structuredClone(val) : undefined),
        };
      },
      collection: (subName: string) => createColRef(`${path}/${subName}`),
      set: async (data: any, options?: { merge?: boolean }) => {
        assertNoUndefined(data, path);
        const prev = (options?.merge && store.has(path)) ? store.get(path) : {};
        const next = { ...prev, ...structuredClone(data) };
        store.set(path, next);
        writes.push({ type: 'set', path, data });
      },
      update: async (data: any) => {
        assertNoUndefined(data, path);
        if (!store.has(path)) {
          const err: any = new Error('NOT_FOUND');
          err.code = 5;
          throw err;
        }
        const prev = store.get(path);
        const next = { ...prev, ...structuredClone(data) };
        store.set(path, next);
        writes.push({ type: 'update', path, data });
      },
      create: async (data: any) => {
        assertNoUndefined(data, path);
        if (store.has(path)) {
          const err: any = new Error('ALREADY_EXISTS');
          err.code = 6;
          throw err;
        }
        store.set(path, structuredClone(data));
        writes.push({ type: 'create', path, data });
      },
      delete: async () => {
        store.delete(path);
        writes.push({ type: 'delete', path });
      },
    };
  };

  const createColRef = (colPath: string): any => ({
    path: colPath,
    doc: (id?: string) => {
      const nextId = id ? id : `auto_${++autoIdCounter}`;
      return createDocRef(`${colPath}/${nextId}`);
    },
  });

  const runTransaction = async <T>(cb: (tx: any) => Promise<T>): Promise<T> => {
    const run = async () => {
      const pendingWrites: FakeDbWrite[] = [];
      const pendingOps: Array<() => void> = [];

      const underlyingTx = {
        get: async (ref: any) => {
          const path = ref.path;
          const exists = store.has(path);
          const val = store.get(path);
          return {
            id: ref.id,
            exists,
            data: () => (exists ? structuredClone(val) : undefined),
          };
        },
        set: (ref: any, data: any, options?: { merge?: boolean }) => {
          assertNoUndefined(data, ref.path);
          pendingWrites.push({ type: 'set', path: ref.path, data });
          pendingOps.push(() => {
            const prev = (options?.merge && store.has(ref.path)) ? store.get(ref.path) : {};
            const next = { ...prev, ...structuredClone(data) };
            store.set(ref.path, next);
          });
        },
        update: (ref: any, data: any) => {
          assertNoUndefined(data, ref.path);
          pendingWrites.push({ type: 'update', path: ref.path, data });
          pendingOps.push(() => {
            const prev = store.get(ref.path);
            const next = { ...prev, ...structuredClone(data) };
            store.set(ref.path, next);
          });
        },
        create: (ref: any, data: any) => {
          assertNoUndefined(data, ref.path);
          pendingWrites.push({ type: 'create', path: ref.path, data });
          pendingOps.push(() => {
            store.set(ref.path, structuredClone(data));
          });
        },
        delete: (ref: any) => {
          pendingWrites.push({ type: 'delete', path: ref.path });
          pendingOps.push(() => {
            store.delete(ref.path);
          });
        },
      };

      const strictTx = new StrictTransaction(underlyingTx);
      const result = await cb(strictTx);

      for (const w of pendingWrites) {
        if (w.type === 'create' && store.has(w.path)) {
          const err: any = new Error('ALREADY_EXISTS');
          err.code = 6;
          throw err;
        }
        if (w.type === 'update' && !store.has(w.path)) {
          const err: any = new Error('NOT_FOUND');
          err.code = 5;
          throw err;
        }
      }

      for (const op of pendingOps) {
        op();
      }
      writes.push(...pendingWrites);
      return result;
    };

    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return await next;
  };

  return {
    collection: (name: string) => createColRef(name),
    runTransaction,
    store,
    writes,
  };
}
