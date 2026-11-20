import { describe, expect, it, vi, beforeEach } from 'vitest';
import { applyEffectiveEcos, createEco, getEco, updateEcoStatus } from './ecoService';
import { backfillBomRevisions } from './bomRevisionService';

describe('ECO Services', () => {
  let mockDb: any;
  let docStore: Map<string, any>;

  beforeEach(() => {
    docStore = new Map();
    vi.clearAllMocks();

    const createDocRef = (path: string) => ({
      id: path.split('/').pop(),
      path,
      get: vi.fn(async () => ({
        exists: docStore.has(path),
        data: () => docStore.get(path),
        id: path.split('/').pop(),
        ref: createDocRef(path)
      })),
      set: vi.fn(async (data: any, opts?: any) => {
        docStore.set(path, opts?.merge && docStore.has(path) ? { ...docStore.get(path), ...data } : data);
      }),
      update: vi.fn(async (data: any) => {
        if (!docStore.has(path)) throw new Error('Not found');
        docStore.set(path, { ...docStore.get(path), ...data });
      }),
      collection: (subCol: string) => createColRef(`${path}/${subCol}`)
    });

    const createColRef = (colPath: string) => ({
      path: colPath,
      doc: (docId?: string) => createDocRef(`${colPath}/${docId || 'auto_id'}`),
      where: vi.fn((field: string, op: string, val: any) => ({
        get: vi.fn(async () => {
          const docs: any[] = [];
          for (const [k, v] of docStore.entries()) {
            if (k.startsWith(colPath + '/') && k.split('/').length === colPath.split('/').length + 1) {
              if (op === '==' && v[field] === val) {
                docs.push({ id: k.split('/').pop(), data: () => v, ref: createDocRef(k) });
              }
            }
          }
          return { docs };
        })
      })),
      count: vi.fn(() => ({
        get: vi.fn(async () => {
          let count = 0;
          for (const k of docStore.keys()) {
            if (k.startsWith(colPath + '/') && k.split('/').length === colPath.split('/').length + 1) count++;
          }
          return { data: () => ({ count }) };
        })
      })),
      get: vi.fn(async () => {
        const docs: any[] = [];
        for (const [k, v] of docStore.entries()) {
          if (k.startsWith(colPath + '/') && k.split('/').length === colPath.split('/').length + 1) {
            docs.push({ id: k.split('/').pop(), data: () => v, ref: createDocRef(k) });
          }
        }
        return { docs };
      })
    });

    mockDb = {
      collection: (col: string) => createColRef(col),
      runTransaction: vi.fn(async (fn: any) => fn({ get: (ref: any) => ref.get(), update: (ref: any, data: any) => ref.update(data) })),
      batch: vi.fn(() => {
        const ops: Array<() => Promise<void>> = [];
        return {
          set: (ref: any, data: any, opts: any) => ops.push(() => ref.set(data, opts)),
          update: (ref: any, data: any) => ops.push(() => ref.update(data)),
          commit: async () => { for (const op of ops) await op(); }
        };
      })
    };
  });

  describe('backfillBomRevisions', () => {
    it('is idempotent: backfills rev A on first run, skips on subsequent run', async () => {
      docStore.set('Companies/COMP_A/BOM/BOM_1', {
        product_name: '브래킷A',
        materials: [{ name: '철판', qty: 1, unit: 'EA' }]
      });

      const res1 = await backfillBomRevisions(mockDb, 'COMP_A', 'user1');
      expect(res1.backfilled).toBe(1);
      expect(res1.skipped).toBe(0);

      const bomDoc = docStore.get('Companies/COMP_A/BOM/BOM_1');
      expect(bomDoc.current_rev).toBe('A');

      const revADoc = docStore.get('Companies/COMP_A/BOM/BOM_1/Versions/A');
      expect(revADoc.status).toBe('ACTIVE');

      const res2 = await backfillBomRevisions(mockDb, 'COMP_A', 'user1');
      expect(res2.backfilled).toBe(0);
      expect(res2.skipped).toBe(1);
    });
  });

  describe('createEco & updateEcoStatus', () => {
    it('creates ECO in DRAFT and handles status updates', async () => {
      const ecoId = await createEco(mockDb, 'COMP_A', 'user1', {
        title: '두께 2T->2.3T 변경',
        bom_id: 'BOM_1',
        item_ids: ['MAT_STEEL'],
        reason: '내구성 강화',
        from_rev: 'A',
        to_rev: 'B',
        effective_date: '2026-11-20',
        new_materials: [{ name: '철판 2.3T', qty: 1, unit: 'EA' }],
        impact: {
          open_orders: [],
          stock_qty: 10,
          open_pos: [],
          summary: { openOrderCount: 0, totalStockQty: 10, openPoCount: 0, affectedParentCount: 0 }
        }
      });

      expect(ecoId).toBeDefined();
      const fetched = await getEco(mockDb, 'COMP_A', ecoId);
      expect(fetched?.status).toBe('DRAFT');

      await expect(updateEcoStatus(mockDb, 'COMP_A', ecoId, 'APPROVED', { actor_uid: 'user2' }))
        .rejects.toMatchObject({ code: 'ECO_STATE_INVALID', status: 409 });
      expect((await getEco(mockDb, 'COMP_A', ecoId))?.status).toBe('DRAFT');

      await updateEcoStatus(mockDb, 'COMP_A', ecoId, 'REVIEW', { actor_uid: 'user1', approval_doc_id: 'APP_123' });
      await expect(updateEcoStatus(mockDb, 'COMP_A', ecoId, 'APPROVED', { actor_uid: 'user1' }))
        .rejects.toMatchObject({ code: 'ECO_SELF_APPROVAL', status: 403 });

      await updateEcoStatus(mockDb, 'COMP_A', ecoId, 'APPROVED', { actor_uid: 'user2' });
      const approved = await getEco(mockDb, 'COMP_A', ecoId);
      expect(approved?.status).toBe('APPROVED');
      expect(approved?.approval_doc_id).toBe('APP_123');

      await expect(updateEcoStatus(mockDb, 'COMP_A', ecoId, 'REJECTED', { actor_uid: 'user2', rejection_reason: '비용 초과' }))
        .rejects.toMatchObject({ code: 'ECO_STATE_INVALID' });
      expect((await getEco(mockDb, 'COMP_A', ecoId))?.status).toBe('APPROVED');
    });

    it('결재 중인 ECO 는 반려되고 반려 사유가 남는다', async () => {
      docStore.set('Companies/COMP_A/Ecos/ECO_R', { status: 'REVIEW', created_by: 'user1' });
      await updateEcoStatus(mockDb, 'COMP_A', 'ECO_R', 'REJECTED', { actor_uid: 'user2', rejection_reason: '비용 초과' });
      const rejected = docStore.get('Companies/COMP_A/Ecos/ECO_R');
      expect(rejected.status).toBe('REJECTED');
      expect(rejected.rejection_reason).toBe('비용 초과');
    });

    it('없는 ECO 는 404 ECO_NOT_FOUND', async () => {
      await expect(updateEcoStatus(mockDb, 'COMP_A', 'NOPE', 'REVIEW', { actor_uid: 'user1' }))
        .rejects.toMatchObject({ code: 'ECO_NOT_FOUND', status: 404 });
    });
  });

  describe('applyEffectiveEcos (KST Effective Date Boundary)', () => {
    it('applies only when asOfDate >= effective_date, updating BOM revision and materials', async () => {
      docStore.set('Companies/COMP_A/BOM/BOM_1', {
        product_name: '브래킷A',
        current_rev: 'A',
        materials: [{ name: '철판 2T', qty: 1, unit: 'EA' }]
      });

      docStore.set('Companies/COMP_A/Ecos/ECO_1', {
        id: 'ECO_1',
        bom_id: 'BOM_1',
        from_rev: 'A',
        to_rev: 'B',
        effective_date: '2026-11-20',
        status: 'APPROVED',
        new_materials: [{ name: '철판 2.3T', qty: 1, unit: 'EA' }]
      });

      const beforeRes = await applyEffectiveEcos(mockDb, 'COMP_A', '2026-11-19');
      expect(beforeRes.appliedEcoIds).toHaveLength(0);

      const onDateRes = await applyEffectiveEcos(mockDb, 'COMP_A', '2026-11-20');
      expect(onDateRes.appliedEcoIds).toEqual(['ECO_1']);

      const updatedBom = docStore.get('Companies/COMP_A/BOM/BOM_1');
      expect(updatedBom.current_rev).toBe('B');
      expect(updatedBom.materials[0].name).toBe('철판 2.3T');
    });
  });
});
