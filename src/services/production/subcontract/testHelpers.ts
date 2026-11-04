import { vi } from 'vitest';
import { createMockDocSnapshot, createMockQuerySnapshot } from '@/tests/mocks/mockFirebase';

export function createChainedMockDb(initialDocs: Record<string, any> = {}) {
  const store = new Map<string, any>(Object.entries(initialDocs));

  const createDocRef = (path: string): any => ({
    id: path.split('/').pop() || 'auto-id',
    path,
    get: vi.fn(async () => {
      const data = store.get(path);
      return createMockDocSnapshot({ exists: !!data, data, id: path.split('/').pop() });
    }),
    set: vi.fn(async (data: any) => {
      store.set(path, data);
    }),
    update: vi.fn(async (data: any) => {
      const prev = store.get(path) || {};
      store.set(path, { ...prev, ...data });
    }),
    collection: vi.fn((subCol: string) => createColRef(`${path}/${subCol}`)),
  });

  const createColRef = (colPath: string): any => ({
    doc: vi.fn((id?: string) => createDocRef(`${colPath}/${id || 'auto-' + Math.random().toString(36).slice(2, 6)}`)),
    where: vi.fn(() => createColRef(colPath)),
    limit: vi.fn(() => createColRef(colPath)),
    orderBy: vi.fn(() => createColRef(colPath)),
    get: vi.fn(async () => {
      const mockDocs: any[] = [];
      for (const [k, v] of store.entries()) {
        if (k.startsWith(`${colPath}/`)) {
          const rest = k.slice(colPath.length + 1);
          if (!rest.includes('/')) {
            const docRef = createDocRef(`${colPath}/${rest}`);
            mockDocs.push({
              id: rest,
              exists: true,
              ref: docRef,
              data: () => v,
              get: (field: string) => v[field],
            });
          }
        }
      }
      return {
        empty: mockDocs.length === 0,
        size: mockDocs.length,
        docs: mockDocs,
        forEach: (cb: any) => mockDocs.forEach(cb),
      };
    }),
  });

  const db: any = {
    store,
    collection: vi.fn((colName: string) => createColRef(colName)),
    doc: vi.fn((docPath: string) => createDocRef(docPath)),
    runTransaction: vi.fn(async (fn: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref.path) {
            const data = store.get(ref.path);
            return createMockDocSnapshot({ exists: !!data, data, id: ref.id });
          }
          if (typeof ref.get === 'function') {
            return await ref.get();
          }
          return createMockDocSnapshot({ exists: true, data: {} });
        }),
        set: vi.fn((ref: any, data: any) => {
          if (ref?.path) store.set(ref.path, data);
        }),
        update: vi.fn((ref: any, data: any) => {
          if (ref?.path) {
            const prev = store.get(ref.path) || {};
            store.set(ref.path, { ...prev, ...data });
          }
        }),
      };
      return await fn(tx);
    }),
  };

  return db;
}
