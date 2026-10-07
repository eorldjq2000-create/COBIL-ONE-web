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

describe('POST /api/production/bom branch isolation (BR-D6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    const bomDoc = { id: 'BOM-123', set: mocks.bomSet, update: mocks.bomUpdate };
    const docMock = vi.fn(() => ({
      collection: vi.fn(() => ({ doc: vi.fn(() => bomDoc) })),
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });
  });

  const validPayload = {
    product_name: '완제품 A',
    product_code: 'P-001',
    unit: '개',
    warehouse_ids: ['WH-01'],
    warehouse_name: '중앙창고',
    materials: [{ name: '자재 1', qty: 2, unit: '개' }],
  };

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/production/bom', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('(e) 마스터(BOM) → branch_uid "공통" 기록 (작성자 B1이어도 공통)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    expect(mocks.bomSet).toHaveBeenCalledTimes(1);
    const setData = mocks.bomSet.mock.calls[0][0];
    expect(setData.branch_uid).toBe('공통');
    const keys = Object.keys(setData);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });

  it('(c) payload branch_uid X 전달되어도 무시하고 "공통" 유지', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });

    const res = await POST(createReq({ ...validPayload, branch_uid: 'X' }));
    expect(res.status).toBe(200);

    expect(mocks.bomSet).toHaveBeenCalledTimes(1);
    const setData = mocks.bomSet.mock.calls[0][0];
    expect(setData.branch_uid).toBe('공통');
  });

  it('(f) 권한 없음 거절 → 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(403);
    expect(mocks.bomSet).toHaveBeenCalledTimes(0);
  });
});
