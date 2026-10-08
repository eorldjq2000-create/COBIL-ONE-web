import { describe, expect, it, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createAsset, listAssets, updateAsset, softDelete } from './fixedAssetStore';

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'FA-202610-0001'),
}));

const validBase = {
  name: '서버 랙 장비',
  category: '전산장비',
  acquired_at: '2026-01-15',
  cost: 5000000,
  residual_value: 500000,
  useful_life_years: 5,
  method: 'STRAIGHT_LINE' as const,
  opening_accumulated: 0,
};

const makeFakeDb = (isolated = false) => ({
  collection: () => ({
    doc: () => ({
      collection: () => ({ doc: () => ({ id: 'doc_id' }) }),
      get: async () => ({ exists: isolated, data: () => ({ branch_isolation: isolated }) }),
    }),
  }),
}) as any;

describe('src/services/finance/fixedAssets/fixedAssetStore', () => {
  it('createAsset: 정상 생성 및 주입 필드 무시', async () => {
    const strictTx = createStrictTx();
    const record = await createAsset({
      company_code: 'COMP_A',
      input: {
        ...validBase,
        branch_uid: 'HACKED',
        status: 'DISPOSED',
        accumulated_depreciation: 9999999,
        company_code: 'COMP_B',
      },
      actor: { uid: 'u1', branch_uid: 'B_SEOUL' },
      transaction: strictTx,
      db: makeFakeDb(),
    });

    expect(record.asset_no).toBe('FA-202610-0001');
    expect(record.branch_uid).toBe('B_SEOUL');
    expect(record.status).toBe('ACTIVE');
    expect(record.accumulated_depreciation).toBe(0);
    expect(record.book_value).toBe(5000000);
    expect(strictTx.getWrites()).toHaveLength(1);
    expect(strictTx.getWrites()[0].type).toBe('set');
  });

  it('createAsset: 존재하지 않는 acquisition_journal_id 거절 및 writes=0', async () => {
    const strictTx = createStrictTx({
      get: async () => ({ exists: false, data: () => null }),
    });

    await expect(
      createAsset({
        company_code: 'COMP_A',
        input: { ...validBase, acquisition_journal_id: 'NON_EXISTENT' },
        actor: { uid: 'u1' },
        transaction: strictTx,
        db: makeFakeDb(),
      })
    ).rejects.toThrow('존재하지 않는 취득 전표입니다.');
    expect(strictTx.getWrites()).toHaveLength(0);
  });

  it('listAssets: is_deleted 제외 및 지점 스코프 필터링', async () => {
    const fakeDb = {
      collection: () => ({
        doc: () => ({
          collection: () => ({
            orderBy: () => ({
              limit: () => ({
                get: async () => ({
                  docs: [
                    { id: '1', data: () => ({ name: 'A1', branch_uid: 'B1', is_deleted: false }) },
                    { id: '2', data: () => ({ name: 'A2', branch_uid: 'B2', is_deleted: false }) },
                    { id: '3', data: () => ({ name: 'A3', branch_uid: 'B1', is_deleted: true }) },
                  ],
                }),
              }),
            }),
          }),
          get: async () => ({ exists: true, data: () => ({ branch_isolation: true }) }),
        }),
      }),
    } as any;

    const items = await listAssets({
      company_code: 'COMP_A',
      actor: { role: 'user', branch_uid: 'B1' },
      db: fakeDb,
    });
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('1');
  });

  it('updateAsset: 상각 이력 후 cost 변경 시 거부 및 writes=0', async () => {
    const strictTx = createStrictTx({
      get: async () => ({
        exists: true,
        data: () => ({ ...validBase, last_dep_month: '2026-03', branch_uid: 'B1', is_deleted: false, status: 'ACTIVE' }),
      }),
    });

    await expect(
      updateAsset({
        company_code: 'COMP_A',
        id: 'asset_1',
        input: { cost: 6000000 },
        actor: { uid: 'u1', branch_uid: 'B1' },
        transaction: strictTx,
        db: makeFakeDb(),
      })
    ).rejects.toThrow('LOCKED_AFTER_DEPRECIATION');
    expect(strictTx.getWrites()).toHaveLength(0);
  });

  it('updateAsset: 처분된 자산 수정 거부 및 타 지점 사용자 거부', async () => {
    const strictTx1 = createStrictTx({
      get: async () => ({ exists: true, data: () => ({ ...validBase, status: 'DISPOSED', is_deleted: false }) }),
    });

    await expect(
      updateAsset({
        company_code: 'COMP_A',
        id: 'asset_1',
        input: { name: '새 이름' },
        actor: { uid: 'u1' },
        transaction: strictTx1,
        db: makeFakeDb(),
      })
    ).rejects.toThrow('삭제되었거나 처분된 자산은 수정할 수 없습니다.');
    expect(strictTx1.getWrites()).toHaveLength(0);

    const strictTx2 = createStrictTx({
      get: async () => ({ exists: true, data: () => ({ ...validBase, status: 'ACTIVE', branch_uid: 'B2', is_deleted: false }) }),
    });

    await expect(
      updateAsset({
        company_code: 'COMP_A',
        id: 'asset_1',
        input: { name: '새 이름' },
        actor: { role: 'user', branch_uid: 'B1' },
        transaction: strictTx2,
        db: makeFakeDb(true),
      })
    ).rejects.toThrow('다른 지점 문서는 수정할 수 없습니다.');
    expect(strictTx2.getWrites()).toHaveLength(0);
  });

  it('softDelete: 상각 이력/처분 시 거절 및 정상 삭제', async () => {
    const strictTx1 = createStrictTx({
      get: async () => ({ exists: true, data: () => ({ ...validBase, last_dep_month: '2026-02', status: 'ACTIVE', is_deleted: false }) }),
    });

    await expect(
      softDelete({
        company_code: 'COMP_A',
        id: 'asset_1',
        actor: { uid: 'u1' },
        transaction: strictTx1,
        db: makeFakeDb(),
      })
    ).rejects.toThrow('USE_DISPOSAL');
    expect(strictTx1.getWrites()).toHaveLength(0);

    const strictTx2 = createStrictTx({
      get: async () => ({ exists: true, data: () => ({ ...validBase, last_dep_month: null, status: 'ACTIVE', is_deleted: false }) }),
    });
    await softDelete({
      company_code: 'COMP_A',
      id: 'asset_1',
      actor: { uid: 'u1' },
      transaction: strictTx2,
      db: makeFakeDb(),
    });
    expect(strictTx2.getWrites()).toHaveLength(1);
    expect(strictTx2.getWrites()[0].data.is_deleted).toBe(true);
  });
});
