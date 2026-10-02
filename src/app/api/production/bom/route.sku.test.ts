import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  bomSet: vi.fn(),
  bomUpdate: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('BOM API - SKU support in materials (route.sku.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    const bomDoc = { id: 'BOM-SKU-1', set: mocks.bomSet, update: mocks.bomUpdate };
    const docMock = vi.fn(() => ({
      collection: vi.fn(() => ({ doc: vi.fn(() => bomDoc) })),
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
  });

  it('자재 목록에 sku_code가 포함된 경우 올바르게 저장된다', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST',
        body: JSON.stringify({
          product_name: '고급 모듈',
          product_code: 'MOD-01',
          warehouse_ids: ['WH-01'],
          materials: [
            { name: '강판', qty: 2, unit: 'EA', sku_code: 'MAT-STEEL-01' },
            { name: '볼트', qty: 10, unit: 'EA', sku_code: '  MAT-BOLT-02  ' },
          ],
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.bomSet).toHaveBeenCalledWith(
      expect.objectContaining({
        product_name: '고급 모듈',
        materials: [
          { name: '강판', qty: 2, unit: 'EA', sku_code: 'MAT-STEEL-01' },
          { name: '볼트', qty: 10, unit: 'EA', sku_code: 'MAT-BOLT-02' },
        ],
      })
    );
  });

  it('자재 목록에 sku_code가 없는 레거시 요청도 정상 저장된다 (하위 호환)', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST',
        body: JSON.stringify({
          product_name: '레거시 모듈',
          warehouse_ids: ['WH-01'],
          materials: [{ name: '철사', qty: 5, unit: 'm' }],
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.bomSet).toHaveBeenCalledWith(
      expect.objectContaining({
        product_name: '레거시 모듈',
        materials: [{ name: '철사', qty: 5, unit: 'm' }],
      })
    );
  });

  it('sku_code가 64자를 초과하면 400 에러를 반환한다', async () => {
    const tooLongSku = 'A'.repeat(65);
    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST',
        body: JSON.stringify({
          product_name: '테스트 제품',
          warehouse_ids: ['WH-01'],
          materials: [{ name: '특수부품', qty: 1, unit: '개', sku_code: tooLongSku }],
        }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('64자');
    expect(mocks.bomSet).not.toHaveBeenCalled();
  });
});
