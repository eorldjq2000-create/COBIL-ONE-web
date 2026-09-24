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

import { POST } from './route';

describe('POST /api/settings/alarms', () => {
  let setMock: any;
  let docMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    setMock = vi.fn().mockResolvedValue(undefined);
    docMock = vi.fn(() => ({ set: setMock }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });
  });

  const createRequest = (body: unknown) =>
    new NextRequest('http://localhost:3000/api/settings/alarms', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('인증 없음 401 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 100 }));
    expect(res.status).toBe(401);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('권한 없음 403 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_1', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 100 }));
    expect(res.status).toBe(403);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('threshold 0 -> 400 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_1', role: 'master' },
    });
    const res = await POST(createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 0 }));
    expect(res.status).toBe(400);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('threshold 1.5 -> 400 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_1', role: 'master' },
    });
    const res = await POST(createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 1.5 }));
    expect(res.status).toBe(400);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('threshold "abc" -> 400 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_1', role: 'master' },
    });
    const res = await POST(createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 'abc' }));
    expect(res.status).toBe(400);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('허용 밖 필드 -> 400 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_1', role: 'master' },
    });
    const res = await POST(
      createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 100, extraField: 'bad' })
    );
    expect(res.status).toBe(400);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('정상 200 + 회사 문서 1회 갱신', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_1', role: 'user' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createRequest({ enableAbnormalQty: true, abnormalQtyThreshold: 500 }));
    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(
      {
        alarmSettings: {
          enableAbnormalQty: true,
          abnormalQtyThreshold: 500,
        },
      },
      { merge: true }
    );
  });
});
