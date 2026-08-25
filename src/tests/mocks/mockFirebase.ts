import { vi } from 'vitest';

export interface MockDocOptions {
  exists?: boolean;
  data?: Record<string, any>;
  id?: string;
}

/**
 * 테스트용 Firestore DocumentSnapshot Mock 생성기
 */
export function createMockDocSnapshot(options: MockDocOptions = {}) {
  const { exists = true, data = {}, id = 'mock-doc-id' } = options;
  return {
    id,
    exists,
    data: vi.fn(() => (exists ? data : undefined)),
    get: vi.fn((field: string) => (exists ? data[field] : undefined)),
  };
}

/**
 * 테스트용 Firestore QuerySnapshot Mock 생성기
 */
export function createMockQuerySnapshot(docs: MockDocOptions[] = []) {
  const mockDocs = docs.map((doc, idx) =>
    createMockDocSnapshot({ ...doc, id: doc.id || `doc-${idx}` })
  );
  return {
    empty: mockDocs.length === 0,
    size: mockDocs.length,
    docs: mockDocs,
    forEach: vi.fn((callback: (doc: any) => void) => mockDocs.forEach(callback)),
  };
}

/**
 * 테스트용 Firestore Admin DB Mock 생성기
 */
export function createMockAdminDb() {
  const store = new Map<string, any>();

  const docMock = (path: string) => ({
    get: vi.fn(async () => {
      const data = store.get(path);
      return createMockDocSnapshot({ exists: !!data, data, id: path.split('/').pop() });
    }),
    set: vi.fn(async (data: any, options?: any) => {
      if (options?.merge && store.has(path)) {
        store.set(path, { ...store.get(path), ...data });
      } else {
        store.set(path, data);
      }
    }),
    update: vi.fn(async (data: any) => {
      if (!store.has(path)) throw new Error(`Document not found: ${path}`);
      store.set(path, { ...store.get(path), ...data });
    }),
    delete: vi.fn(async () => {
      store.delete(path);
    }),
  });

  const collectionMock = (colPath: string) => ({
    doc: vi.fn((docId?: string) => docMock(`${colPath}/${docId || 'auto-id'}`)),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn(async () => createMockQuerySnapshot([])),
    add: vi.fn(async (data: any) => {
      const id = `auto-${Date.now()}`;
      store.set(`${colPath}/${id}`, data);
      return { id };
    }),
  });

  return {
    store,
    collection: vi.fn((colName: string) => collectionMock(colName)),
    doc: vi.fn((docPath: string) => docMock(docPath)),
    runTransaction: vi.fn(async (updateFunction: (transaction: any) => Promise<any>) => {
      const transactionMock = {
        get: vi.fn(async (ref: any) => {
          return createMockDocSnapshot({ exists: true, data: {} });
        }),
        set: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      };
      return await updateFunction(transactionMock);
    }),
    batch: vi.fn(() => ({
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => {}),
    })),
  };
}
