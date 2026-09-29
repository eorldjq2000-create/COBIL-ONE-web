import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((val: number) => ({ _increment: val })),
  },
}));

import { POST } from './route';

const postReq = (body: any) =>
  new NextRequest('http://localhost:3000/api/finance/journal/extend', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('/api/finance/journal/extend route permission tests', () => {
  const company_code = 'COMP-A';
  const runTransactionMock = vi.fn();
  const updateMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    runTransactionMock.mockReset().mockImplementation(async (cb: any) => {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 1000 }), docs: [] }),
        update: updateMock,
        set: vi.fn(),
      };
      return await cb(tx);
    });
    const docMock = vi.fn(() => ({
      collection: vi.fn(() => ({ where: vi.fn(() => ({})), doc: vi.fn(() => ({})) })),
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction: runTransactionMock,
    });
  });

  it('1. 권한표 canWriteFinance true (판정 목 true) → 허용 (200) 및 인자 단언', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'fin-caller',
      userData: { company_code, role: 'member' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(postReq({ count: 1 }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('fin-caller', company_code, 'canWriteFinance', expect.anything());
  });

  it('2. 판정 false·개인 없음 → 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'fin-caller',
      userData: { company_code, role: 'member' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(postReq({ count: 1 }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('권한이 없습니다');
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('3. permission_level: 80 만 있고 판정 false·개인 없음 → 403 + 쓰기 0회 (옛 우회 제거)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'fin-caller',
      userData: { company_code, role: 'member', permission_level: 80 },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(postReq({ count: 1 }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('권한이 없습니다');
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });
});
