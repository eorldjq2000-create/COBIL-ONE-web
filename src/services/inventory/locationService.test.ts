import { describe, it, expect, beforeEach } from 'vitest';
import { createLocation, updateLocation, listLocations, LocationServiceError } from './locationService';

class MockStrictTransaction {
  hasWritten = false;
  writes: Array<{ type: string; path: string; data?: any }> = [];
  constructor(public store: Map<string, any>) {}
  async get(ref: any) {
    if (this.hasWritten) throw new Error('reads before writes violation');
    const data = this.store.get(ref.path);
    return { exists: data !== undefined, data: () => data };
  }
  create(ref: any, data: any) { this.hasWritten = true; this.writes.push({ type: 'create', path: ref.path, data }); this.store.set(ref.path, data); }
  update(ref: any, data: any) { this.hasWritten = true; this.writes.push({ type: 'update', path: ref.path, data }); this.store.set(ref.path, { ...(this.store.get(ref.path) || {}), ...data }); }
  delete(ref: any) { this.hasWritten = true; this.writes.push({ type: 'delete', path: ref.path }); this.store.delete(ref.path); }
}

function createMockDb(store: Map<string, any>, holder: { tx?: MockStrictTransaction }) {
  const docRef = (p: string): any => ({
    path: p, id: p.split('/').pop()!,
    get: async () => ({ exists: store.has(p), data: () => store.get(p) }),
    collection: (sub: string) => colRef(`${p}/${sub}`),
  });
  const colRef = (cp: string): any => ({
    path: cp, doc: (id?: string) => docRef(`${cp}/${id || 'auto-id-123'}`),
    where: (f: string, op: string, v: any) => ({
      get: async () => ({ docs: [...store.entries()].filter(([p, val]) => p.startsWith(`${cp}/`) && val?.[f] === v).map(([p, val]) => ({ id: p.split('/').pop()!, data: () => val })) }),
    }),
  });
  return { collection: colRef, runTransaction: async (fn: any) => { const tx = new MockStrictTransaction(store); holder.tx = tx; return await fn(tx); } } as any;
}

describe('locationService with strict transactions', () => {
  const cc = 'COMP01';
  let store: Map<string, any>;
  let holder: { tx?: MockStrictTransaction };
  let db: any;

  beforeEach(() => {
    store = new Map();
    holder = {};
    db = createMockDb(store, holder);
  });

  it('createLocation: writes exactly 1 location create and 1 reservation create', async () => {
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    const loc = await createLocation(db, cc, { uid: 'user-1', role: 'admin' }, {
      warehouse_id: 'wh-1', code: '  a-01  ', zone: 'Z1', rack: 'R1', bin: 'B1', name: '첫번째',
    });
    expect(loc.code_norm).toBe('A-01');
    expect(loc.branch_uid).toBe('B1');
    expect(holder.tx?.writes.map(w => w.type)).toEqual(['create', 'create']);
    expect(holder.tx?.writes[1].path).toBe(`Companies/${cc}/LocationCodes/wh-1__A-01`);
  });

  it('createLocation: same code with different casing throws CODE_TAKEN and 0 writes', async () => {
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    store.set(`Companies/${cc}/LocationCodes/wh-1__A-01`, { location_id: 'existing-loc' });
    await expect(
      createLocation(db, cc, { uid: 'u1', role: 'admin' }, { warehouse_id: 'wh-1', code: '  a-01  ' })
    ).rejects.toThrowError(LocationServiceError);
    expect(holder.tx?.writes).toHaveLength(0);
  });

  it('createLocation: same code in different warehouse is allowed', async () => {
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    store.set(`Companies/${cc}/Inventory_Lists/wh-2`, { branch_uid: 'B2' });
    store.set(`Companies/${cc}/LocationCodes/wh-1__A-01`, { location_id: 'existing-loc-1' });
    const loc = await createLocation(db, cc, { uid: 'u1', role: 'admin' }, { warehouse_id: 'wh-2', code: 'A-01' });
    expect(loc.warehouse_id).toBe('wh-2');
    expect(holder.tx?.writes).toHaveLength(2);
  });

  it('createLocation: deleted warehouse throws WAREHOUSE_NOT_FOUND and 0 writes', async () => {
    store.set(`Companies/${cc}/Inventory_Lists/wh-del`, { is_deleted: true });
    await expect(
      createLocation(db, cc, { uid: 'u1', role: 'admin' }, { warehouse_id: 'wh-del', code: 'A-01' })
    ).rejects.toThrowError(/WAREHOUSE_NOT_FOUND|지정된 창고가/);
    expect(holder.tx?.writes).toHaveLength(0);
  });

  it('updateLocation: code change does 1 create, 1 update, 1 delete in one transaction', async () => {
    store.set(`Companies/${cc}/Locations/loc-1`, { warehouse_id: 'wh-1', code: 'A-01', code_norm: 'A-01', branch_uid: 'B1' });
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    store.set(`Companies/${cc}/LocationCodes/wh-1__A-01`, { location_id: 'loc-1' });
    const updated = await updateLocation(db, cc, { uid: 'u1', role: 'admin' }, 'loc-1', { code: 'A-02', name: '새이름' });
    expect(updated.code_norm).toBe('A-02');
    expect(holder.tx?.writes.map(w => w.type)).toEqual(['create', 'update', 'delete']);
    expect(holder.tx?.writes[0].path).toBe(`Companies/${cc}/LocationCodes/wh-1__A-02`);
    expect(holder.tx?.writes[2].path).toBe(`Companies/${cc}/LocationCodes/wh-1__A-01`);
  });

  it('createLocation: body warehouse_id & branch_uid spoofing is ignored', async () => {
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    const loc = await createLocation(db, cc, { uid: 'u1', role: 'admin' }, {
      warehouse_id: 'wh-1', code: 'SEC-1', ...({ branch_uid: 'ATTACKER' } as any),
    });
    expect(loc.branch_uid).toBe('B1');
  });

  it('branch isolation: switch on + B2 staff on B1 warehouse -> BRANCH_FORBIDDEN and 0 writes', async () => {
    store.set(`Companies/${cc}`, { branch_isolation: true });
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    const actor = { uid: 'b2-user', role: 'user', branch_uid: 'B2', allowed_branch_uids: [] };
    await expect(createLocation(db, cc, actor, { warehouse_id: 'wh-1', code: 'SEC-2' })).rejects.toThrowError(LocationServiceError);
    expect(holder.tx?.writes).toHaveLength(0);
  });

  it('branch isolation: switch off -> allowed for different branch', async () => {
    store.set(`Companies/${cc}`, { branch_isolation: false });
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    const actor = { uid: 'b2-user', role: 'user', branch_uid: 'B2', allowed_branch_uids: [] };
    const loc = await createLocation(db, cc, actor, { warehouse_id: 'wh-1', code: 'SEC-3' });
    expect(loc.id).toBeDefined();
    expect(holder.tx?.writes).toHaveLength(2);
  });

  it('listLocations: returns locations sorted by code_norm in memory', async () => {
    store.set(`Companies/${cc}/Inventory_Lists/wh-1`, { branch_uid: 'B1' });
    store.set(`Companies/${cc}/Locations/l3`, { warehouse_id: 'wh-1', code_norm: 'C-01' });
    store.set(`Companies/${cc}/Locations/l1`, { warehouse_id: 'wh-1', code_norm: 'A-01' });
    store.set(`Companies/${cc}/Locations/l2`, { warehouse_id: 'wh-1', code_norm: 'B-01' });
    const list = await listLocations(db, cc, { uid: 'admin', role: 'admin' }, 'wh-1');
    expect(list.map(l => l.code_norm)).toEqual(['A-01', 'B-01', 'C-01']);
  });
});
