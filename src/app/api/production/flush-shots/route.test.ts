import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  batchUpdate: vi.fn(),
  batchCommit: vi.fn(),
  logShotCount: vi.fn(),
  increment: vi.fn((val: number) => ({ _increment: val })),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/db/productionOfflineDb', () => ({ logShotCount: mocks.logShotCount }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: (v: number) => mocks.increment(v),
    serverTimestamp: () => 'MOCK_TIMESTAMP',
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn((id: string) => ({ id })),
        })),
      })),
    })),
    batch: vi.fn(() => ({
      update: mocks.batchUpdate,
      commit: mocks.batchCommit.mockResolvedValue(undefined),
    })),
  })),
}));

import { POST } from './route';

describe('POST /api/production/flush-shots', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'prod_worker',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const postReq = (body: unknown) =>
    new NextRequest('http://localhost/api/production/flush-shots', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('미인증 401·DB 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(postReq({ shots: { EQ_1: 10 } }));
    expect(res.status).toBe(401);
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('BUG: verifyUser 가 200이나 company_code 누락 시 401 대신 400 반환 (production/flush-shots/route.ts:24)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'prod_worker', userData: { role: 'staff' } });
    const res = await POST(postReq({ shots: { EQ_1: 10 } }));
    expect(res.status).toBe(401);
  });

  it('BUG: 쓰기 권한(canWriteProduction) 검사 누락 — 비권한자도 설비 샷수 갱신 가능 (production/flush-shots/route.ts)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'unauthorized_user',
      userData: { company_code: 'COMP_A', role: 'viewer', permissions: {} },
    });
    const res = await POST(postReq({ shots: { EQ_1: 10 } }));
    expect(res.status).toBe(403);
  });

  it('입력 검증: shots 누락 시 400·DB 쓰기 0', async () => {
    const res = await POST(postReq({}));
    expect(res.status).toBe(400);
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('테넌트 격리: 타사 company_code 지정 시 403 거부', async () => {
    const res = await POST(postReq({ company_code: 'OTHER_CORP', shots: { EQ_1: 5 } }));
    expect(res.status).toBe(403);
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('정상 경로: 샷수 배치 갱신 및 SQLite 로컬 큐 연동 200', async () => {
    const res = await POST(postReq({ shots: { EQ_1: 15, EQ_2: 0, EQ_3: -1 } }));
    expect(res.status).toBe(200);
    expect(mocks.batchUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.logShotCount).toHaveBeenCalledWith('EQ_1', 15);
    expect(mocks.batchCommit).toHaveBeenCalled();
  });
});
