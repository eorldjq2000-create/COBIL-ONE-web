import { vi } from 'vitest';

function assertNoUndefinedFields(obj: any, path = '') {
  if (obj === undefined) {
    throw new Error(`Firestore update error: Field ${path || 'value'} cannot be undefined`);
  }
  if (obj && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      const fieldPath = path ? `${path}.${key}` : key;
      if (value === undefined) {
        throw new Error(`Firestore update error: Field ${fieldPath} cannot be undefined`);
      }
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        assertNoUndefinedFields(value, fieldPath);
      }
    }
  }
}

export function createMockHelpdeskDb() {
  const store: Record<string, any> = {};

  function makeDoc(fullPath: string) {
    const id = fullPath.split('/').pop() || 'auto';
    return {
      id,
      path: fullPath,
      get: vi.fn(async () => ({
        id,
        exists: !!store[fullPath],
        data: () => store[fullPath],
      })),
      set: vi.fn(async (data: any) => {
        store[fullPath] = { ...data };
      }),
      update: vi.fn(async (patch: any) => {
        assertNoUndefinedFields(patch);
        store[fullPath] = { ...store[fullPath], ...patch };
      }),
      collection: (sub: string) => makeCollection(`${fullPath}/${sub}`),
    };
  }

  function makeCollection(colPath: string) {
    const queryObj = {
      limit: () => queryObj,
      orderBy: () => queryObj,
      where: () => queryObj,
      get: vi.fn(async () => {
        const matches = Object.entries(store).filter(([k]) =>
          k.startsWith(`${colPath}/`)
        );
        return {
          empty: matches.length === 0,
          forEach: (cb: any) => {
            matches.forEach(([k, d]) =>
              cb({ id: k.split('/').pop(), data: () => d })
            );
          },
        };
      }),
    };

    return {
      path: colPath,
      doc: (docId?: string) =>
        makeDoc(`${colPath}/${docId || `id_${Date.now()}_${Math.random()}`}`),
      where: () => queryObj,
      limit: () => queryObj,
      orderBy: () => queryObj,
      get: queryObj.get,
    };
  }

  const mockDb = {
    store,
    collection: (name: string) => makeCollection(name),
    runTransaction: vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          const data = store[ref.path];
          return { exists: !!data, data: () => data };
        }),
        set: vi.fn((ref: any, data: any) => {
          store[ref.path] = { ...data };
        }),
        update: vi.fn((ref: any, patch: any) => {
          assertNoUndefinedFields(patch);
          store[ref.path] = { ...store[ref.path], ...patch };
        }),
      };
      return cb(tx);
    }),
  };

  return mockDb;
}
