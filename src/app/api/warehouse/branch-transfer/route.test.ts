import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/warehouse/branch-transfer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const setupDbMock = (sourceQty = 20, updateMock = vi.fn()) => {
    const docMock: any = vi.fn(() => ({
      collection: vi.fn(() => ({
        doc: docMock,
        where: vi.fn(() => ({ limit: vi.fn(() => ({ isQuery: true })) })),
      })),
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (ref: any) => ref?.isQuery
          ? { empty: false, docs: [{ ref: { id: 'dest-1' }, data: () => ({ quantity: 10 }) }] }
          : { exists: true, data: () => ({ quantity: sourceQty, image_url: '' }) }),
        update: updateMock,
        set: vi.fn(),
      })),
    });
    return { updateMock };
  };

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', { method: 'POST', body: JSON.stringify({}) }));
    expect(res.status).toBe(401);
  });

  it('rejects when source and destination warehouse are identical with 400', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({ fromListId: 'WH-1', toListId: 'WH-1', itemId: 'ITEM-1', sku_code: 'SKU-1', amount: 5 }),
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('출발 지점과 도착 지점은 같을 수 없습니다');
  });

  it('executes atomic transfer when source has sufficient stock', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A', user_name: 'Agent' } });
    const { updateMock } = setupDbMock(20);
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({ fromListId: 'WH-1', toListId: 'WH-2', itemId: 'ITEM-1', sku_code: 'SKU-1', amount: 5 }),
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(updateMock).toHaveBeenCalled();
  });

  it('rejects when user has no canManageWarehouse permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-no', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({ fromListId: 'WH-1', toListId: 'WH-2', itemId: 'ITEM-1', sku_code: 'SKU-1', amount: 5 }),
    }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canManageWarehouse');
  });

  it.each([-1, 0, 1.5, 'abc'])('rejects invalid amount %s with 400', async (invalidAmount) => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({ fromListId: 'WH-1', toListId: 'WH-2', itemId: 'ITEM-1', sku_code: 'SKU-1', amount: invalidAmount }),
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('수량은 1 이상의 정수여야 합니다');
  });

  it('accepts valid string amount "5" and executes transfer with number 5', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A', user_name: 'Agent' } });
    const { updateMock } = setupDbMock(20);
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({ fromListId: 'WH-1', toListId: 'WH-2', itemId: 'ITEM-1', sku_code: 'SKU-1', amount: '5' }),
    }));
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ quantity: 15 }));
  });

  it('rejects when source has insufficient stock with 400 and 0 writes', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A', user_name: 'Agent' } });
    const { updateMock } = setupDbMock(3);
    const res = await POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({ fromListId: 'WH-1', toListId: 'WH-2', itemId: 'ITEM-1', sku_code: 'SKU-1', amount: 5 }),
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('재고가 부족합니다');
    expect(updateMock).not.toHaveBeenCalled();
  });
});
