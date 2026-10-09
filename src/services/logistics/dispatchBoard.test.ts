import { describe, it, expect, vi } from 'vitest';
import { getDispatchBoard } from './dispatchBoard';

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(async (_uid, _cc, _perm, _db) => false),
}));

describe('dispatchBoard', () => {
  function createMockDb(opts: {
    branchIsolation?: boolean;
    shipments?: any[];
    sheets?: any[];
    vehicles?: any[];
    items?: Record<string, any>;
    addresses?: Record<string, any>;
  }) {
    const {
      branchIsolation = false,
      shipments = [],
      sheets = [],
      vehicles = [],
      items = {},
      addresses = {},
    } = opts;

    return {
      collection: (colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: (_cc: string) => ({
              get: async () => ({
                exists: true,
                data: () => ({ branch_isolation: branchIsolation }),
              }),
              collection: (subCol: string) => {
                if (subCol === 'Shipments') {
                  return {
                    where: (_field: string, _op: string, _val: any) => ({
                      where: (_f2: string, _op2: string, sinceDate: any) => ({
                        orderBy: () => ({
                          limit: () => ({
                            get: async () => {
                              const filtered = shipments.filter(
                                (s) => new Date(s.created_at).getTime() >= new Date(sinceDate).getTime()
                              );
                              return {
                                docs: filtered.map((s) => ({ id: s.id, data: () => s })),
                              };
                            },
                          }),
                        }),
                      }),
                    }),
                  };
                }
                if (subCol === 'DispatchSheets') {
                  return {
                    where: (_f: string, _op: string, dateVal: string) => ({
                      get: async () => {
                        const matched = sheets.filter((sh) => sh.date === dateVal);
                        return {
                          docs: matched.map((sh) => ({ id: sh.id, data: () => sh })),
                        };
                      },
                    }),
                  };
                }
                if (subCol === 'Vehicles') {
                  return {
                    get: async () => ({
                      docs: vehicles.map((v) => ({ id: v.id, data: () => v })),
                    }),
                  };
                }
                if (subCol === 'Lists') {
                  return {
                    doc: (whId: string) => ({
                      collection: () => ({
                        doc: (itId: string) => ({
                          id: itId,
                          _key: `${whId}:${itId}`,
                        }),
                      }),
                    }),
                  };
                }
                if (subCol === 'ClientDeliveryAddresses') {
                  return {
                    doc: (cid: string) => ({
                      id: cid,
                      _cid: cid,
                    }),
                  };
                }
                return { doc: () => ({ get: async () => ({ exists: false }) }) };
              },
            }),
          };
        }
        return {};
      },
      getAll: async (...refs: any[]) => {
        return refs.map((ref) => {
          if (ref.id && items[ref.id]) {
            return { exists: true, id: ref.id, data: () => items[ref.id] };
          }
          if (ref.id && addresses[ref.id]) {
            return { exists: true, id: ref.id, data: () => addresses[ref.id] };
          }
          return { exists: false, id: ref.id, data: () => ({}) };
        });
      },
    };
  }

  it('날짜 형식이 잘못되면 400 에러를 던진다', async () => {
    const db = createMockDb({});
    await expect(
      getDispatchBoard(db, 'COMP1', { date: '2026-1-1' }, { uid: 'u1', userData: { role: 'admin' } })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('30일 경계: 29일 전 출하는 포함되고 31일 전 출하는 제외된다', async () => {
    const now = Date.now();
    const day29 = new Date(now - 29 * 24 * 60 * 60 * 1000).toISOString();
    const day31 = new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString();

    const db = createMockDb({
      shipments: [
        { id: 'S-29', status: 'READY', created_at: day29, items: [] },
        { id: 'S-31', status: 'READY', created_at: day31, items: [] },
      ],
    });

    const res = await getDispatchBoard(
      db,
      'COMP1',
      { date: '2026-10-10' },
      { uid: 'u1', userData: { role: 'admin' } }
    );
    expect(res.unassigned.map((u: any) => u.shipment_id)).toEqual(['S-29']);
  });

  it('지점 격리 켠 회사에서 지점 사용자는 자기 지점 데이터만 조회한다', async () => {
    const now = new Date().toISOString();
    const db = createMockDb({
      branchIsolation: true,
      shipments: [
        { id: 'S-MY', status: 'READY', branch_uid: 'BR-1', created_at: now, items: [] },
        { id: 'S-OTHER', status: 'READY', branch_uid: 'BR-2', created_at: now, items: [] },
      ],
      sheets: [
        { id: 'SH-MY', date: '2026-10-10', status: 'DRAFT', branch_uid: 'BR-1' },
        { id: 'SH-OTHER', date: '2026-10-10', status: 'DRAFT', branch_uid: 'BR-2' },
      ],
      vehicles: [
        { id: 'V-MY', plate_no: '11가1111', branch_uid: 'BR-1', is_active: true },
        { id: 'V-OTHER', plate_no: '22나2222', branch_uid: 'BR-2', is_active: true },
      ],
    });

    const actor = {
      uid: 'u-branch',
      userData: { role: 'user', branch_uid: 'BR-1', branches: ['BR-1'] },
    };

    const res = await getDispatchBoard(db, 'COMP1', { date: '2026-10-10' }, actor);
    expect(res.unassigned.map((s: any) => s.shipment_id)).toEqual(['S-MY']);
    expect(res.sheets.map((s: any) => s.id)).toEqual(['SH-MY']);
    expect(res.vehicles.map((v: any) => v.id)).toEqual(['V-MY']);
  });

  it('canWrite: master/admin은 true, 권한 없는 일반 사용자는 false', async () => {
    const db = createMockDb({});
    const resAdmin = await getDispatchBoard(
      db,
      'COMP1',
      { date: '2026-10-10' },
      { uid: 'u-admin', userData: { role: 'admin' } }
    );
    expect(resAdmin.canWrite).toBe(true);

    const resUser = await getDispatchBoard(
      db,
      'COMP1',
      { date: '2026-10-10' },
      { uid: 'u-user', userData: { role: 'user' } }
    );
    expect(resUser.canWrite).toBe(false);
  });
});
