import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const dbCalls = { get: 0, set: 0, update: 0, runTransaction: 0 };

const mockTx = {
  get: vi.fn(async () => {
    dbCalls.get++;
    return { exists: true, data: () => ({}) };
  }),
  set: vi.fn(async () => {
    dbCalls.set++;
  }),
  update: vi.fn(async () => {
    dbCalls.update++;
  }),
};

const makeDocRef = () => ({
  get: vi.fn(async () => {
    dbCalls.get++;
    return { exists: true, data: () => ({}) };
  }),
  set: vi.fn(async () => {
    dbCalls.set++;
  }),
  update: vi.fn(async () => {
    dbCalls.update++;
  }),
});

const makeCollRef = () => ({
  doc: vi.fn(() => makeDocRef()),
});

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
  readTokenState: vi.fn(),
  writeConsume: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => makeCollRef()),
    runTransaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => {
      dbCalls.runTransaction++;
      return await cb(mockTx);
    }),
  })),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

vi.mock('@/services/tokens/tokenLedger', () => ({
  readTokenState: mocks.readTokenState,
  writeConsume: mocks.writeConsume,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: vi.fn((val: number) => ({ _increment: val })),
  },
}));

import { POST } from './route';

const postReq = (body: Record<string, unknown> = { count: 1 }) =>
  new NextRequest('http://localhost:3000/api/qms/attachments/extend', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/qms/attachments/extend permission tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbCalls.get = 0;
    dbCalls.set = 0;
    dbCalls.update = 0;
    dbCalls.runTransaction = 0;
    mocks.readTokenState.mockResolvedValue({ balance: 10000 });
  });

  it('생산 쓰기 권한 없는 사원 → 403 + 토큰 원장 쓰기(runTransaction·set·update) 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(postReq({ count: 1 }));

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json).toEqual({ error: '품질 권한이 없습니다.' });
    expect(dbCalls.runTransaction).toBe(0);
    expect(dbCalls.set).toBe(0);
    expect(dbCalls.update).toBe(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'staff-1',
      'COMP-A',
      'canWriteProduction',
      expect.anything()
    );
  });

  it('master → 권한 조회 없이 통과해 다음 단계로 진행(403 아님)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(postReq({ count: 1 }));

    expect(res.status).not.toBe(403);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
    expect(dbCalls.runTransaction).toBe(1);
    expect(dbCalls.update).toBe(1);
    expect(mocks.writeConsume).toHaveBeenCalledTimes(1);
  });
});
