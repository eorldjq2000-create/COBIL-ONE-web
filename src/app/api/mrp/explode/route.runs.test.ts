import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const store = new Map<string, any>();
  const setMock = vi.fn((path: string, data: any) => { store.set(path, data); return Promise.resolve(); });
  const getMock = vi.fn((path: string) => {
    const data = store.get(path);
    return Promise.resolve({ exists: Boolean(data), id: path.split('/').pop(), data: () => data });
  });
  const accessedPaths: string[] = [];
  const mockDb = {
    collection: vi.fn((col: string) => ({
      doc: vi.fn((docId: string) => {
        const fullPrefix = `${col}/${docId}`;
        accessedPaths.push(fullPrefix);
        return {
          get: () => getMock(fullPrefix),
          set: (data: any) => setMock(fullPrefix, data),
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subDocId: string) => {
              const subPath = `${fullPrefix}/${subCol}/${subDocId}`;
              accessedPaths.push(subPath);
              return { get: () => getMock(subPath), set: (data: any) => setMock(subPath, data) };
            }),
          })),
        };
      }),
    })),
  };
  return { verifyUser: vi.fn(), loadMrpInput: vi.fn(), mockDb, store, setMock, getMock, accessedPaths };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/lib/mrp/mrpDataLoader', () => ({ loadMrpInput: mocks.loadMrpInput }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: vi.fn().mockResolvedValue(true),
  checkWritePermission: vi.fn().mockResolvedValue(true),
}));

import { POST } from './route';

describe('POST /api/mrp/explode (MC3 runs & loader integration)', () => {
  const mockBOMRoot = {
    itemId: 'PROD-A', itemName: 'Finished Good A', qtyPerParent: 1, unitPrice: 10000, currentStock: 0,
    children: [
      { itemId: 'RAW-1', itemName: 'Raw Mat 1', qtyPerParent: 2, unitPrice: 100, currentStock: 0, preferredVendorId: 'VEND-1', preferredVendorName: 'Vendor 1' },
      { itemId: 'RAW-2', itemName: 'Raw Mat 2', qtyPerParent: 1, unitPrice: 200, currentStock: 0 },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.store.clear();
    mocks.accessedPaths.length = 0;
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'admin', uid: 'user-1' }, uid: 'user-1' });
  });

  it('productId 경로: 로더 호출(목)·엔진 결과·MrpRuns set 1회, 협력사 미포함, vendorStatus 확인', async () => {
    mocks.loadMrpInput.mockResolvedValue({ root: mockBOMRoot, flags: { leadTimeAssumedItems: ['RAW-2'] }, readCount: 5 });
    const req = new NextRequest('http://localhost:3000/api/mrp/explode', {
      method: 'POST', body: JSON.stringify({ targetOrderQty: 10, productId: 'PROD-A', targetDueDate: '2026-10-30' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(mocks.loadMrpInput).toHaveBeenCalledTimes(1);
    expect(mocks.setMock).toHaveBeenCalledTimes(1);
    expect(body.runId).toBeDefined();
    expect(JSON.stringify(body)).not.toContain('협력사');
    const raw1 = body.materials.find((m: any) => m.itemId === 'RAW-1');
    const raw2 = body.materials.find((m: any) => m.itemId === 'RAW-2');
    expect(raw1.vendorStatus).toBe('확인됨');
    expect(raw1.leadTimeAssumed).toBe(false);
    expect(raw2.vendorStatus).toBe('거래처 미지정');
    expect(raw2.leadTimeAssumed).toBe(true);
  });

  it('같은 입력 재호출 시 set 0회 및 reused true 반환', async () => {
    mocks.loadMrpInput.mockResolvedValue({ root: mockBOMRoot, flags: { leadTimeAssumedItems: [] }, readCount: 5 });
    const reqPayload = { targetOrderQty: 10, productId: 'PROD-A', targetDueDate: '2026-10-30' };
    await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify(reqPayload) }));
    expect(mocks.setMock).toHaveBeenCalledTimes(1);
    mocks.setMock.mockClear();
    mocks.loadMrpInput.mockClear();
    const res2 = await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify(reqPayload) }));
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.reused).toBe(true);
    expect(mocks.setMock).toHaveBeenCalledTimes(0);
    expect(mocks.loadMrpInput).toHaveBeenCalledTimes(0);
  });

  it('force: true 시 재계산 후 set 1회 수행', async () => {
    mocks.loadMrpInput.mockResolvedValue({ root: mockBOMRoot, flags: { leadTimeAssumedItems: [] }, readCount: 5 });
    const reqPayload = { targetOrderQty: 10, productId: 'PROD-A', targetDueDate: '2026-10-30' };
    await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify(reqPayload) }));
    mocks.setMock.mockClear();
    mocks.loadMrpInput.mockClear();
    const forceRes = await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify({ ...reqPayload, force: true }) }));
    expect(forceRes.status).toBe(200);
    const body = await forceRes.json();
    expect(body.reused).toBeUndefined();
    expect(mocks.loadMrpInput).toHaveBeenCalledTimes(1);
    expect(mocks.setMock).toHaveBeenCalledTimes(1);
  });

  it('BOM 없음 400 및 set 0회', async () => {
    mocks.loadMrpInput.mockResolvedValue({ root: null, flags: {}, readCount: 1 });
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify({ targetOrderQty: 10, productId: 'NOT-FOUND' }) }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('BOM을 찾을 수 없습니다.');
    expect(mocks.setMock).toHaveBeenCalledTimes(0);
  });

  it('bomTree 경로: set 0회 및 runId 미포함', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify({ targetOrderQty: 5, bomTree: [mockBOMRoot] }) }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.runId).toBeUndefined();
    expect(mocks.setMock).toHaveBeenCalledTimes(0);
  });

  it('수량 0 시 400 및 set 0회', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify({ targetOrderQty: 0, productId: 'PROD-A' }) }));
    expect(res.status).toBe(400);
    expect(mocks.setMock).toHaveBeenCalledTimes(0);
  });

  it('다른 회사 경로 미접근 검증', async () => {
    mocks.loadMrpInput.mockResolvedValue({ root: mockBOMRoot, flags: {}, readCount: 1 });
    await POST(new NextRequest('http://localhost:3000/api/mrp/explode', { method: 'POST', body: JSON.stringify({ targetOrderQty: 10, productId: 'PROD-A' }) }));
    for (const p of mocks.accessedPaths) {
      expect(p.startsWith('Companies/COMP-A')).toBe(true);
      expect(p).not.toContain('OTHER-COMP');
    }
  });
});
