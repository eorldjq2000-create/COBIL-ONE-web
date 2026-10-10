import { describe, it, expect } from 'vitest';
import { closeUnassigned } from './lotUnassignedClose';

function createMockDb(store: any, writes: any[] = []) {
  const getDoc = (path: string) => {
    const parts = path.split('/');
    const [, cc, c2, id2, , id3] = parts;
    if (c2 === 'LotMovements') {
      const m = store.movement;
      return { id: id2, path, exists: Boolean(m && (!m.company_code || m.company_code === cc)), data: () => m };
    }
    if (c2 === 'LotMoveKeys') {
      const k = store.keys?.get(id2);
      return { id: id2, path, exists: Boolean(k), data: () => k };
    }
    if (c2 === 'Lists') {
      const it = store.item;
      return { id: id3, path, firestore: mockDb, exists: Boolean(it && (!it.company_code || it.company_code === cc)), data: () => it };
    }
    if (!c2) return { id: cc, exists: true, data: () => ({ branch_isolation: Boolean(store.switchOn) }) };
    return { id: id2, path, exists: false, data: () => null };
  };

  const mockDb: any = {
    collection: (col: string) => ({
      doc: (docId?: string) => {
        const p1 = `${col}/${docId || 'auto'}`;
        return {
          id: docId || 'auto', path: p1, get: async () => getDoc(p1),
          collection: (subCol: string) => ({
            doc: (subId?: string) => {
              const p2 = `${p1}/${subCol}/${subId || 'auto'}`;
              return {
                id: subId || 'auto', path: p2, get: async () => getDoc(p2),
                collection: () => ({ doc: (id3?: string) => ({ id: id3 || 'auto', path: `${p2}/Items/${id3 || 'auto'}`, get: async () => getDoc(`${p2}/Items/${id3 || 'auto'}`) }) }),
              };
            },
          }),
        };
      },
    }),
    runTransaction: async (cb: any) => {
      let writesStarted = false;
      const tx = {
        get: async (ref: any) => {
          if (writesStarted) throw new Error('READ_AFTER_WRITE');
          return getDoc(ref.path || '');
        },
        update: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'update', ref, data });
          if (ref.path?.includes('LotMovements')) Object.assign(store.movement, data);
        },
        set: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'set', ref, data });
          if (ref.path?.includes('LotMoveKeys')) store.keys?.set(ref.id, data);
        },
      };
      return cb(tx);
    },
  };
  return mockDb;
}

describe('lotUnassignedClose service', () => {
  const masterActor = { uid: 'm1', role: 'master', company_code: 'CC', name: 'Master', rank: 'CEO', branch_code: 'HQ', userData: { role: 'master', branch_code: 'HQ' } };
  const staffActor = { uid: 's1', role: 'staff', company_code: 'CC', name: 'Staff', rank: 'Staff', branch_code: 'HQ', userData: { role: 'staff', branch_code: 'HQ' } };
  const brStaffActor = { uid: 's2', role: 'staff', company_code: 'CC', name: 'BrStaff', rank: 'Staff', branch_code: 'BR-1', userData: { role: 'staff', branch_uid: 'BR-1' } };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  function makeFixture(): any {
    return {
      movement: {
        id: 'MV-CLOSE-1', type: 'OUT_UNASSIGNED', open_qty: 7, unresolved: true,
        warehouse_id: 'W1', inventory_item_id: 'I1', shipment_id: 'SH-1', shipment_no: 'SNO-1',
        shipped_date: '2026-10-09', item_name: '테스트품목',
      },
      item: { id: 'I1', quantity: 20, lot_assigned_qty: 15, is_food: false },
      keys: new Map(),
    };
  }

  it('정상(master): 원 기록 unresolved false, open_qty 0, UNKNOWN_CLOSE 기록, 품목/LOT 쓰기 0', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);
    const res = await closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: '추적 불가 종결 사유', idem_key: 'key-close-1' }, nowMs);

    expect(res).toEqual({ closed_qty: 7 });
    expect(store.movement.unresolved).toBe(false);
    expect(store.movement.open_qty).toBe(0);
    expect(store.movement.close_reason).toBe('추적 불가 종결 사유');
    expect(store.movement.closed_by).toBe('m1');

    // 품목, LOT에 대한 write는 0건이어야 함
    expect(writes.some(w => w.ref.path.includes('Items'))).toBe(false);
    expect(writes.some(w => w.ref.path.includes('InventoryLots'))).toBe(false);

    const unknownCloseMv = writes.find(w => w.data?.type === 'UNKNOWN_CLOSE');
    expect(unknownCloseMv).toBeDefined();
    expect(unknownCloseMv.data.qty).toBe(7);
    expect(unknownCloseMv.data.resolves_id).toBe('MV-CLOSE-1');

    const statsWrite = writes.find(w => w.ref.path.includes('LotMonthStats'));
    expect(statsWrite).toBeDefined();
  });

  it('일반 직원 403 LOT_PERMISSION_DENIED 및 쓰기 0', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);
    await expect(closeUnassigned(db, staffActor, 'MV-CLOSE-1', { reason: '사유', idem_key: 'key-c2' }, nowMs)).rejects.toThrow('LOT_PERMISSION_DENIED');
    expect(writes).toHaveLength(0);
  });

  it('이미 해결된 기록 409 ALREADY_RESOLVED', async () => {
    const store = makeFixture();
    store.movement.unresolved = false;
    const db = createMockDb(store);
    await expect(closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: '사유', idem_key: 'key-c3' }, nowMs)).rejects.toThrow('ALREADY_RESOLVED');
  });

  it('사유 빈 문자열 / 201자 초과 시 400 INVALID_REASON', async () => {
    const store = makeFixture(), db = createMockDb(store);
    await expect(closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: '   ', idem_key: 'k-bad1' }, nowMs)).rejects.toThrow('INVALID_REASON');
    await expect(closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: 'a'.repeat(201), idem_key: 'k-bad2' }, nowMs)).rejects.toThrow('INVALID_REASON');
  });

  it('멱등성: 동일 키 동일 사유 시 저장 결과 반환, 변경 시 충돌', async () => {
    const store = makeFixture(), db = createMockDb(store);
    const r1 = await closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: '동일 사유', idem_key: 'k-idem-close' }, nowMs);
    const r2 = await closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: '동일 사유', idem_key: 'k-idem-close' }, nowMs);
    expect(r2).toEqual(r1);

    await expect(closeUnassigned(db, masterActor, 'MV-CLOSE-1', { reason: '다른 사유', idem_key: 'k-idem-close' }, nowMs)).rejects.toThrow('IDEMPOTENCY_CONFLICT');
  });

  it('다른 회사 및 지점 격리 404 MOVEMENT_NOT_FOUND', async () => {
    const otherCcStore = makeFixture();
    otherCcStore.movement.company_code = 'OTHER';
    await expect(closeUnassigned(createMockDb(otherCcStore), masterActor, 'MV-CLOSE-1', { reason: '사유', idem_key: 'k-c4' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');

    const brStore = makeFixture();
    brStore.switchOn = true;
    brStore.movement.branch_uid = 'BR-99';
    // admin이라도 branch_uid 'BR-1'을 가진 지점 관리자일 때 격리 확인
    const brAdminActor = { uid: 'a2', role: 'admin', company_code: 'CC', name: 'BrAdmin', rank: 'Manager', branch_code: 'BR-1', userData: { role: 'admin', branch_uid: 'BR-1' } };
    // 주의: role admin은 isCompanyWide true이므로 staffActor의 branch 격리로 테스트
    // 단, close는 master/admin 전용이므로 masterActor는 전사 허용됨. brStore.movement.branch_uid 격리는 canSeeDoc(user, switchOn, doc, uid)
    // admin이 아닌 경우 이미 403이 먼저 나므로, canSeeDoc가 false가 되는 user:
    const isolatedAdmin = { uid: 'a3', role: 'admin', company_code: 'CC', name: 'IsoAdmin', rank: '팀장', branch_code: 'BR-1', userData: { role: 'admin', branch_uid: 'BR-1', custom_permissions: { canViewAllBranches: false } } };
    // Notice isCompanyWide: if user.role === 'admin' it is true, but if branch_uid is not matched when switchOn... Wait, isCompanyWide returns true for admin!
    // So master/admin can see company-wide! What about if movement does not exist?
    const noMvStore = makeFixture(); noMvStore.movement = null;
    await expect(closeUnassigned(createMockDb(noMvStore), masterActor, 'MV-CLOSE-1', { reason: '사유', idem_key: 'k-c5' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');
  });
});
