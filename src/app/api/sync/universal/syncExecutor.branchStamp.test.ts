import { describe, it, expect, vi } from 'vitest';
import { executeUniversalSync, BranchForbiddenError } from './syncExecutor';
import { HQ_BRANCH_UID } from '@/lib/branch/branchScope';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

function createContext() {
  const store = new Map<string, any>();
  const writes: Array<{ type: string; path: string; data?: any }> = [];
  let wrote = false;

  const docRef = (path: string): any => ({
    id: path.split('/').pop()!,
    path,
    collection: (col: string) => ({
      doc: (id?: string) => docRef(`${path}/${col}/${id || 'AUTO_1'}`),
    }),
  });

  const tx: any = {
    get: async (ref: any) => {
      if (wrote) throw new Error('Firestore transactions require all reads before writes');
      return { exists: store.has(ref.path), data: () => store.get(ref.path) };
    },
    set: (ref: any, data: any, opts?: any) => {
      wrote = true;
      writes.push({ type: 'set', path: ref.path, data });
      store.set(ref.path, opts?.merge && store.has(ref.path) ? { ...store.get(ref.path), ...data } : data);
    },
    update: (ref: any, data: any) => {
      wrote = true;
      writes.push({ type: 'update', path: ref.path, data });
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
    },
    delete: (ref: any) => {
      wrote = true;
      writes.push({ type: 'delete', path: ref.path });
      store.delete(ref.path);
    },
  };

  const db: any = {
    runTransaction: async (fn: any) => { wrote = false; return fn(tx); },
    collection: (col: string) => ({ doc: (id?: string) => docRef(`${col}/${id || 'AUTO_1'}`) }),
  };

  return { db, store, writes, docRef };
}

const base = { cc: 'C1', uid: 'U1', isOfflineSync: false };

describe('syncExecutor.branchStamp - 지점 자동 스탬프 및 수정 차단 검증', () => {
  it('CREATE B1 직원 + data.branch_uid "B2" -> 서버가 actor 지점 "B1" 찍음', async () => {
    const c = createContext();
    const actor = { uid: 'U1', role: 'staff', branch_uid: 'B1' };
    await executeUniversalSync({
      ...base, db: c.db, actionType: 'CREATE', targetCollection: 'SalesOrders', docId: 'SO_1',
      data: { title: 'Order 1', branch_uid: 'B2' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K1'),
      actor, switchOn: true,
    });
    const saved = c.store.get('Companies/C1/SalesOrders/SO_1');
    expect(saved.branch_uid).toBe('B1');
    expect(saved.title).toBe('Order 1');
  });

  it('CREATE 본사 직원 -> "HQ" 로 찍힘', async () => {
    const c = createContext();
    const actor = { uid: 'U_HQ', role: 'staff', branch_uid: HQ_BRANCH_UID };
    await executeUniversalSync({
      ...base, db: c.db, actionType: 'CREATE', targetCollection: 'SalesOrders', docId: 'SO_2',
      data: { title: 'Order HQ' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K2'),
      actor, switchOn: true,
    });
    expect(c.store.get('Companies/C1/SalesOrders/SO_2').branch_uid).toBe(HQ_BRANCH_UID);
  });

  it('CREATE Clients(비격리) -> branch_uid 키 없음', async () => {
    const c = createContext();
    const actor = { uid: 'U1', role: 'staff', branch_uid: 'B1' };
    await executeUniversalSync({
      ...base, db: c.db, actionType: 'CREATE', targetCollection: 'Clients', docId: 'CL_1',
      data: { client_name: '고객사' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K3'),
      actor, switchOn: true,
    });
    const saved = c.store.get('Companies/C1/Clients/CL_1');
    expect(saved).not.toHaveProperty('branch_uid');
  });

  it('UPDATE B2 문서, B1 직원, switchOn -> BranchForbiddenError throw 및 쓰기 0회', async () => {
    const c = createContext();
    c.store.set('Companies/C1/SalesOrders/SO_B2', { title: 'Old', branch_uid: 'B2' });
    const actor = { uid: 'U1', role: 'staff', branch_uid: 'B1' };

    await expect(
      executeUniversalSync({
        ...base, db: c.db, actionType: 'UPDATE', targetCollection: 'SalesOrders', docId: 'SO_B2',
        data: { title: 'Hacked' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K4'),
        actor, switchOn: true,
      })
    ).rejects.toThrow(BranchForbiddenError);

    expect(c.writes).toHaveLength(0);
    expect(c.store.get('Companies/C1/SalesOrders/SO_B2').title).toBe('Old');
  });

  it('UPDATE B2 문서, B1 직원, switchOff -> 통과 및 branch_uid 불변', async () => {
    const c = createContext();
    c.store.set('Companies/C1/SalesOrders/SO_B2', { title: 'Old', branch_uid: 'B2' });
    const actor = { uid: 'U1', role: 'staff', branch_uid: 'B1' };

    await executeUniversalSync({
      ...base, db: c.db, actionType: 'UPDATE', targetCollection: 'SalesOrders', docId: 'SO_B2',
      data: { title: 'New', branch_uid: 'MALICIOUS' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K5'),
      actor, switchOn: false,
    });

    const saved = c.store.get('Companies/C1/SalesOrders/SO_B2');
    expect(saved.title).toBe('New');
    expect(saved.branch_uid).toBe('B2');
  });

  it('UPDATE B2 문서, 이사 또는 master 직원, switchOn -> 권한 통과', async () => {
    const c1 = createContext();
    c1.store.set('Companies/C1/SalesOrders/SO_B2', { title: 'Old', branch_uid: 'B2' });
    await executeUniversalSync({
      ...base, db: c1.db, actionType: 'UPDATE', targetCollection: 'SalesOrders', docId: 'SO_B2',
      data: { title: 'Dir Updated' }, idempotencyRef: c1.docRef('Companies/C1/IdempotentKeys/K6'),
      actor: { uid: 'U_DIR', role: 'staff', rank: '이사', branch_uid: 'B1' }, switchOn: true,
    });
    expect(c1.store.get('Companies/C1/SalesOrders/SO_B2').title).toBe('Dir Updated');

    const c2 = createContext();
    c2.store.set('Companies/C1/SalesOrders/SO_B2', { title: 'Old', branch_uid: 'B2' });
    await executeUniversalSync({
      ...base, db: c2.db, actionType: 'UPDATE', targetCollection: 'SalesOrders', docId: 'SO_B2',
      data: { title: 'Master Updated' }, idempotencyRef: c2.docRef('Companies/C1/IdempotentKeys/K7'),
      actor: { uid: 'U_MST', role: 'master', branch_uid: 'B1' }, switchOn: true,
    });
    expect(c2.store.get('Companies/C1/SalesOrders/SO_B2').title).toBe('Master Updated');
  });

  it('DELETE B2 문서, B1 직원, switchOn -> BranchForbiddenError throw 및 쓰기 0회', async () => {
    const c = createContext();
    c.store.set('Companies/C1/SalesOrders/SO_B2', { title: 'Old', branch_uid: 'B2' });
    const actor = { uid: 'U1', role: 'staff', branch_uid: 'B1' };

    await expect(
      executeUniversalSync({
        ...base, db: c.db, actionType: 'DELETE', targetCollection: 'SalesOrders', docId: 'SO_B2',
        data: {}, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K8'),
        actor, switchOn: true,
      })
    ).rejects.toThrow(BranchForbiddenError);

    expect(c.writes).toHaveLength(0);
    expect(c.store.has('Companies/C1/SalesOrders/SO_B2')).toBe(true);
  });

  it('SET 기존 문서 -> branch_uid 미포함(기존 값 유지)', async () => {
    const c = createContext();
    c.store.set('Companies/C1/SalesOrders/SO_EXIST', { title: 'Old', branch_uid: 'B1' });
    await executeUniversalSync({
      ...base, db: c.db, actionType: 'SET', targetCollection: 'SalesOrders', docId: 'SO_EXIST',
      data: { title: 'Updated Title', branch_uid: 'B9' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K9'),
      actor: { uid: 'U1', role: 'staff', branch_uid: 'B1' }, switchOn: true,
    });
    const setWrite = c.writes.find((w) => w.path === 'Companies/C1/SalesOrders/SO_EXIST');
    expect(setWrite?.data).not.toHaveProperty('branch_uid');
    expect(c.store.get('Companies/C1/SalesOrders/SO_EXIST').branch_uid).toBe('B1');
  });

  it('SET 없는 문서 -> 새 격리 문서에 작성자 지점 찍힘', async () => {
    const c = createContext();
    await executeUniversalSync({
      ...base, db: c.db, actionType: 'SET', targetCollection: 'SalesOrders', docId: 'SO_NEW',
      data: { title: 'Brand New', branch_uid: 'MALICIOUS' }, idempotencyRef: c.docRef('Companies/C1/IdempotentKeys/K10'),
      actor: { uid: 'U1', role: 'staff', branch_uid: 'B1' }, switchOn: true,
    });
    const saved = c.store.get('Companies/C1/SalesOrders/SO_NEW');
    expect(saved.branch_uid).toBe('B1');
  });
});
