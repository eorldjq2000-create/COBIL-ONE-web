import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  txGet: vi.fn(),
  txUpdate: vi.fn(),
  txSet: vi.fn(),
  runTransaction: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

const mockDocRef = (path: string) => ({
  id: path.split('/').pop() || 'mock_doc',
  path,
});

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((col: string) => ({
      doc: vi.fn((id?: string) => ({
        ...mockDocRef(`${col}/${id || 'id'}`),
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((subId?: string) => mockDocRef(`${col}/${id || 'id'}/${subCol}/${subId || 'gen_id'}`)),
        })),
      })),
    })),
    runTransaction: mocks.runTransaction,
  })),
}));

import { POST } from './route';

describe('POST /api/production/routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_routing',
      userData: { company_code: 'COMP_A', name: '김기술', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: mocks.txGet,
        update: mocks.txUpdate,
        set: mocks.txSet,
      };
      return cb(tx);
    });

    mocks.txGet.mockResolvedValue({
      exists: true,
      data: () => ({
        totalQty: 100,
        completedQty: 20,
        reworkQty: 0,
        scrapQty: 0,
        stationName: 'CNC가공',
        item: '정밀 샤프트',
      }),
    });
  });

  const postReq = (body: unknown) =>
    new NextRequest('http://localhost/api/production/routing', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('미인증 401·DB 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(postReq({ stepId: 'step_1', goodQty: 10 }));
    expect(res.status).toBe(401);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('BUG: verifyUser 가 200이나 company_code 누락 시 401 반환 검사 없음 (production/routing/route.ts:16)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_routing', userData: { name: '김기술' } });
    const res = await POST(postReq({ stepId: 'step_1', goodQty: 10 }));
    expect(res.status).toBe(401);
  });

  it('BUG: 쓰기 권한(canWriteProduction) 검사 누락 — 비권한자도 공정 실적 및 불량 집계 쓰기 가능 (production/routing/route.ts)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'no_perm_user',
      userData: { company_code: 'COMP_A', role: 'viewer', permissions: {} },
    });
    const res = await POST(postReq({ stepId: 'step_1', goodQty: 10 }));
    expect(res.status).toBe(403);
  });

  it('입력 검증: stepId 또는 실적 수량 <= 0 시 400·쓰기 0', async () => {
    const res1 = await POST(postReq({ goodQty: 10 }));
    expect(res1.status).toBe(400);

    const res2 = await POST(postReq({ stepId: 'step_1', goodQty: 0, reworkQty: 0, scrapQty: 0 }));
    expect(res2.status).toBe(400);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('테넌트 격리 및 정상 공정 실적 기록 (양품+불량 품질연동) 200', async () => {
    const res = await POST(postReq({
      company_code: 'ATTACKER_CORP',
      stepId: 'step_1',
      goodQty: 30,
      reworkQty: 5,
      scrapQty: 5,
      memo: '공구 마모 불량',
    }));
    expect(res.status).toBe(200);
    expect(mocks.txUpdate).toHaveBeenCalled();
    expect(mocks.txSet).toHaveBeenCalledTimes(2);

    const updateCall = mocks.txUpdate.mock.calls[0];
    expect(updateCall[0].path).toBe('Companies/COMP_A/Production_Routings/step_1');
    expect(updateCall[1].completedQty).toBe(50);
    expect(updateCall[1].scrapQty).toBe(5);
  });
});
