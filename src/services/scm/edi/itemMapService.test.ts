import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { listItemMap, putItemMapLine, deleteItemMapLine, validatePartnerSku } from './itemMapService';

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async (_db: any, cc: string) => {
    if (cc === 'COMP_A') {
      return [
        { id: 'it_1', listId: 'list_1', ref: {} as any, data: { sku_code: 'SKU_100', company_code: 'COMP_A' } },
        { id: 'it_2', listId: 'list_2', ref: {} as any, data: { sku_code: 'SKU_200', company_code: 'COMP_A' } },
      ];
    }
    return [{ id: 'it_b', listId: 'list_b', ref: {} as any, data: { sku_code: 'SKU_B', company_code: 'COMP_B' } }];
  }),
}));

vi.mock('@/lib/branch/serverScope', () => ({
  readBranchSwitch: vi.fn(async () => true),
}));

vi.mock('@/lib/branch/branchScope', () => ({
  canSeeDoc: vi.fn((userData: any, _switchOn: boolean, doc: any) => {
    if (doc.branch_uid && userData.branch_uid && doc.branch_uid !== userData.branch_uid) return false;
    return true;
  }),
}));

function buildDb(store: { partner?: any; map?: Record<string, any> }) {
  const p = store.partner || null;
  const m = store.map || {};
  let strictTx: any = null;

  return {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => ({
          doc: vi.fn((id: string) => ({
            id,
            get: vi.fn(async () => ({
              exists: sub === 'EdiPartners' ? p !== null : m[id] !== undefined,
              data: () => (sub === 'EdiPartners' ? p : m[id]),
            })),
            collection: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({
                  docs: Object.keys(m).map((k) => ({ id: k, data: () => m[k] })),
                })),
              })),
              doc: vi.fn((mapId: string) => ({
                id: mapId,
                get: vi.fn(async () => ({ exists: m[mapId] !== undefined, data: () => m[mapId] })),
              })),
            })),
          })),
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const underlying = {
        get: vi.fn(async (ref: any) => {
          if (ref.id === 'p1') return { exists: p !== null, data: () => p };
          return { exists: m[ref.id] !== undefined, data: () => m[ref.id] };
        }),
        set: vi.fn((ref: any, data: any) => { m[ref.id] = data; }),
        update: vi.fn((ref: any, data: any) => { if (ref.id === 'p1') Object.assign(p, data); else Object.assign(m[ref.id], data); }),
        delete: vi.fn((ref: any) => { delete m[ref.id]; }),
      };
      strictTx = createStrictTx(underlying);
      return cb(strictTx);
    }),
    getStrictTx: () => strictTx,
  };
}

describe('itemMapService', () => {
  const adminActor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B1' } };
  const viewerActor = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer', branch_uid: 'B1' } };
  const otherBranchActor = { uid: 'u3', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B2' } };

  it('validates partner_sku correctly and rejects invalid characters', () => {
    expect(validatePartnerSku('PARTNER-123')).toBe('PARTNER-123');
    expect(validatePartnerSku('SKU%20ABC')).toBe('SKU ABC');
    expect(() => validatePartnerSku('')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('   ')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A'.repeat(49))).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A~B')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A*B')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A|B')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A^B')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A\tB')).toThrow('INVALID_SKU');
    expect(() => validatePartnerSku('A\x00B')).toThrow('INVALID_SKU');
  });

  it('puts new item, overwrites, turns off (active=false), and deletes line with strict tx', async () => {
    const partner = { partner_id: 'p1', branch_uid: 'B1', itemmap_count: 0 };
    const mapStore: Record<string, any> = {};
    const db = buildDb({ partner, map: mapStore });

    const putRes = await putItemMapLine(db, adminActor, 'p1', 'SKU-001', { item_id: 'it_1', uom: 'BOX' }, 1000);
    expect(putRes.status).toBe(201);
    expect(putRes.body.partner_sku).toBe('SKU-001');
    expect(putRes.body.sku_code).toBe('SKU_100');
    expect(partner.itemmap_count).toBe(1);
    expect(db.getStrictTx().getHasWritten()).toBe(true);

    const updateRes = await putItemMapLine(db, adminActor, 'p1', 'SKU-001', { item_id: 'it_2', active: false }, 1001);
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.active).toBe(false);
    expect(partner.itemmap_count).toBe(1);

    const listRes = await listItemMap(db, adminActor, 'p1');
    expect(listRes.item_map.length).toBe(1);

    const delRes = await deleteItemMapLine(db, adminActor, 'p1', 'SKU-001', 1002);
    expect(delRes.ok).toBe(true);
    expect(partner.itemmap_count).toBe(0);
    expect(mapStore['SKU-001']).toBeUndefined();
  });

  it('rejects putItemMapLine with other company item_id -> 404 and 0 writes', async () => {
    const partner = { partner_id: 'p1', branch_uid: 'B1', itemmap_count: 0 };
    const db = buildDb({ partner });
    await expect(putItemMapLine(db, adminActor, 'p1', 'SKU-X', { item_id: 'it_b' }, 1000)).rejects.toThrow('ITEM_NOT_FOUND');
    expect(db.getStrictTx()).toBeNull();
  });

  it('rejects putItemMapLine when limit of 5000 is reached with 409 and 0 writes', async () => {
    const partner = { partner_id: 'p1', branch_uid: 'B1', itemmap_count: 5000 };
    const db = buildDb({ partner });
    await expect(putItemMapLine(db, adminActor, 'p1', 'NEW-SKU', { item_id: 'it_1' }, 1000)).rejects.toThrow('ITEMMAP_LIMIT');
    expect(db.getStrictTx().getWrites().length).toBe(0);
  });

  it('enforces branch isolation (other branch -> 404 and 0 writes)', async () => {
    const partner = { partner_id: 'p1', branch_uid: 'B1', itemmap_count: 0 };
    const db = buildDb({ partner });
    await expect(putItemMapLine(db, otherBranchActor, 'p1', 'SKU-01', { item_id: 'it_1' }, 1000)).rejects.toThrow('PARTNER_NOT_FOUND');
    expect(db.getStrictTx().getWrites().length).toBe(0);
    await expect(listItemMap(db, otherBranchActor, 'p1')).rejects.toThrow('PARTNER_NOT_FOUND');
  });

  it('enforces permissions: viewer 403 on all operations', async () => {
    const partner = { partner_id: 'p1', branch_uid: 'B1', itemmap_count: 0 };
    const db = buildDb({ partner });
    await expect(listItemMap(db, viewerActor, 'p1')).rejects.toThrow('EDI_FORBIDDEN');
    await expect(putItemMapLine(db, viewerActor, 'p1', 'S1', { item_id: 'it_1' }, 1000)).rejects.toThrow('EDI_FORBIDDEN');
    await expect(deleteItemMapLine(db, viewerActor, 'p1', 'S1', 1000)).rejects.toThrow('EDI_FORBIDDEN');
  });
});
