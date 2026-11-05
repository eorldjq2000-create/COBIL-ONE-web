import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { PATCH, DELETE } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  docStore: new Map<string, any>(),
  currentStrictTx: null as any,
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'FA-202610-0001'),
}));

vi.mock('@/lib/firebaseAdmin', () => {
  const getDb = () => ({
    runTransaction: (cb: any) => cb(mocks.currentStrictTx),
    collection: (col: string) => ({
      doc: () => ({
        collection: (subCol: string) => ({
          doc: (subId: string) => ({
            id: subId,
            get: async () => ({
              exists: mocks.docStore.has(`${subCol}/${subId}`),
              data: () => mocks.docStore.get(`${subCol}/${subId}`),
            }),
          }),
        }),
        get: async () => ({ exists: true, data: () => ({ branch_isolation: true }) }),
      }),
    }),
  });
  return {
    adminDb: new Proxy({}, {
      get: (_target, prop) => (getDb() as any)[prop],
    }),
    getAdminDb: getDb,
  };
});

const baseAsset = {
  name: '업무용 차량',
  category: '차량운반구',
  cost: 30000000,
  residual_value: 3000000,
  useful_life_years: 5,
  method: 'STRAIGHT_LINE',
  opening_accumulated: 0,
  accumulated_depreciation: 0,
  book_value: 30000000,
  year_start_book_value: 30000000,
  last_dep_month: null,
  status: 'ACTIVE',
  branch_uid: 'B_SEOUL',
  is_deleted: false,
};

describe('PATCH & DELETE /api/finance/fixed-assets/[id]', () => {
  beforeEach(() => {
    mocks.docStore.clear();
    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset });
    mocks.currentStrictTx = createStrictTx({
      get: async (ref: any) => {
        const path = `FixedAssets/${ref.id}`;
        return { exists: mocks.docStore.has(path), data: () => mocks.docStore.get(path) };
      },
      update: (ref: any, data: any) => {
        const path = `FixedAssets/${ref.id}`;
        mocks.docStore.set(path, { ...mocks.docStore.get(path), ...data });
      },
    });
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'user', branch_uid: 'B_SEOUL' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('PATCH: 상각 이력 후 cost 변경 시 400 LOCKED_AFTER_DEPRECIATION & writes=0', async () => {
    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset, last_dep_month: '2026-03' });
    const req = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', {
      method: 'PATCH',
      body: JSON.stringify({ cost: 35000000 }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('LOCKED_AFTER_DEPRECIATION');
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);
  });

  it('PATCH: 상각 이력 후 name 변경은 200 성공', async () => {
    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset, last_dep_month: '2026-03' });
    const req = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', {
      method: 'PATCH',
      body: JSON.stringify({ name: '신형 업무용 차량' }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res.status).toBe(200);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(1);
    expect(mocks.docStore.get('FixedAssets/FA_100').name).toBe('신형 업무용 차량');
  });

  it('PATCH: 처분된 자산 409 및 타 지점 사용자 403 & writes=0', async () => {
    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset, status: 'DISPOSED' });
    const req1 = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', {
      method: 'PATCH',
      body: JSON.stringify({ name: '이름변경' }),
    });
    const res1 = await PATCH(req1, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res1.status).toBe(409);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);

    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset, branch_uid: 'B_BUSAN' });
    const req2 = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', {
      method: 'PATCH',
      body: JSON.stringify({ name: '이름변경' }),
    });
    const res2 = await PATCH(req2, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res2.status).toBe(403);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);
  });

  it('DELETE: 상각 이력/처분 시 409 USE_DISPOSAL 및 타 지점 403 & writes=0', async () => {
    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset, last_dep_month: '2026-04' });
    const req1 = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', { method: 'DELETE' });
    const res1 = await DELETE(req1, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res1.status).toBe(409);
    const json1 = await res1.json();
    expect(json1.error).toBe('USE_DISPOSAL');
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);

    mocks.docStore.set('FixedAssets/FA_100', { ...baseAsset, branch_uid: 'B_BUSAN' });
    const req2 = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', { method: 'DELETE' });
    const res2 = await DELETE(req2, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res2.status).toBe(403);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);
  });

  it('DELETE: 이력 0건 정상 삭제 시 200 & is_deleted=true', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/fixed-assets/FA_100', { method: 'DELETE' });
    const res = await DELETE(req, { params: Promise.resolve({ id: 'FA_100' }) });
    expect(res.status).toBe(200);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(1);
    expect(mocks.docStore.get('FixedAssets/FA_100').is_deleted).toBe(true);
  });
});
