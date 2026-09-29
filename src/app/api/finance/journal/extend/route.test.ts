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

describe('/api/finance/journal/extend', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const postReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/finance/journal/extend', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('count -10 → 400 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });
    const runTransaction = vi.fn();
    mocks.getAdminDb.mockReturnValue({ runTransaction });

    const res = await POST(postReq({ count: -10 }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('count는 1 이상 100 이하의 정수여야 합니다.');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('count 1.5 → 400 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });
    const runTransaction = vi.fn();
    mocks.getAdminDb.mockReturnValue({ runTransaction });

    const res = await POST(postReq({ count: 1.5 }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('count는 1 이상 100 이하의 정수여야 합니다.');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('count 0 및 101 초과 → 400 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });
    const runTransaction = vi.fn();
    mocks.getAdminDb.mockReturnValue({ runTransaction });

    const res0 = await POST(postReq({ count: 0 }));
    expect(res0.status).toBe(400);

    const res101 = await POST(postReq({ count: 101 }));
    expect(res101.status).toBe(400);
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('권한 없는 직원 → 403 + 쓰기 0', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-1',
      userData: {
        company_code: 'COMP-A',
        role: 'member',
        custom_permissions: { canWriteFinance: false },
      },
    });
    const runTransaction = vi.fn();
    mocks.getAdminDb.mockReturnValue({ runTransaction });

    const res = await POST(postReq({ count: 1 }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('권한이 없습니다');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('대표 count 1 → 기존 성공 동작', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });
    const updateMock = vi.fn();
    const setMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 500 }), docs: [] }),
        update: updateMock,
        set: setMock,
      };
      return await cb(transaction);
    });
    const docMock = vi.fn(() => ({
      id: 'new-coin-tx-id',
      collection: vi.fn(() => ({ where: vi.fn(() => ({})), doc: vi.fn(() => ({ id: 'new-coin-tx-id' })) })),
    }));
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: docMock })), runTransaction });

    const res = await POST(postReq({ count: 1 }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deductedCoins).toBe(100);
    expect(updateMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ journal_extension_credits: { _increment: 1 } })
    );
    expect(updateMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ai_token_balance: 400 })
    );
    expect(setMock).toHaveBeenCalled();
  });

  it('custom_permissions.canWriteFinance === true 직원도 연장 가능 및 할인 적용 (10건 → 10% 할인 900코인)', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'finance-staff-1',
      userData: {
        company_code: 'COMP-A',
        role: 'member',
        custom_permissions: { canWriteFinance: true },
      },
    });
    const updateMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ ai_token_balance: 1000 }), docs: [] }),
        update: updateMock,
        set: vi.fn(),
      };
      return await cb(transaction);
    });
    const docMock = vi.fn(() => ({
      collection: vi.fn(() => ({ where: vi.fn(() => ({})), doc: vi.fn(() => ({})) })),
    }));
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: docMock })), runTransaction });

    const res = await POST(postReq({ count: 10 }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deductedCoins).toBe(900);
    expect(updateMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ journal_extension_credits: { _increment: 10 } })
    );
    expect(updateMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ai_token_balance: 100 })
    );
  });
});
