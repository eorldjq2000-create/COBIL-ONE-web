import { describe, it, expect, vi } from 'vitest';
import { executeUniversalSync } from './syncExecutor';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

function ctx() {
  const store = new Map<string, any>();
  const writes: Array<{ path: string; data?: any }> = [];
  let wrote = false;
  const docRef = (path: string): any => ({
    id: path.split('/').pop()!, path,
    collection: (c: string) => ({ doc: (id?: string) => docRef(`${path}/${c}/${id || 'AUTO'}`) }),
  });
  const tx: any = {
    get: async (r: any) => {
      if (wrote) throw new Error('read after write');
      return { exists: store.has(r.path), data: () => store.get(r.path) };
    },
    set: (r: any, data: any, o?: any) => { wrote = true; writes.push({ path: r.path, data }); store.set(r.path, o?.merge ? { ...store.get(r.path), ...data } : data); },
    update: (r: any, data: any) => { wrote = true; writes.push({ path: r.path, data }); store.set(r.path, { ...store.get(r.path), ...data }); },
    delete: (r: any) => { wrote = true; store.delete(r.path); },
  };
  const db: any = {
    runTransaction: async (fn: any) => { wrote = false; return fn(tx); },
    collection: (c: string) => ({ doc: (id?: string) => docRef(`${c}/${id || 'AUTO'}`) }),
  };
  return { db, store, writes, docRef };
}

const TARGET = 'Companies/C1/Items/D1';
const base = { cc: 'C1', uid: 'U1', targetCollection: 'Items', docId: 'D1', isOfflineSync: false };
const mkData = () => ({ branch_uid: 'X', branch_id: 'Y', branchCode: 'Z', title: 'keep', qty: 3 });

describe('syncExecutor - 클라이언트 지점 필드 제거 (BR-SEC1)', () => {
  for (const actionType of ['CREATE', 'UPDATE', 'SET']) {
    it(`${actionType}: 저장 문서에 지점 3키 없음, 다른 키 보존, 원본 불변`, async () => {
      const c = ctx();
      if (actionType !== 'CREATE') c.store.set(TARGET, { title: 'old' });
      const data = mkData();
      await executeUniversalSync({
        ...base, db: c.db, actionType, data,
        idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K1'),
      });
      const saved = c.writes.find((w) => w.path === TARGET)!.data;
      expect(saved).not.toHaveProperty('branch_uid');
      expect(saved).not.toHaveProperty('branch_id');
      expect(saved).not.toHaveProperty('branchCode');
      expect(saved.title).toBe('keep');
      expect(saved.qty).toBe(3);
      expect(data).toEqual(mkData());
    });
  }
});
