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

describe('POST /api/production/routing branch_uid recording (BR-D3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: mocks.txGet,
        update: mocks.txUpdate,
        set: mocks.txSet,
      };
      return cb(tx);
    });
  });

  function getClaimSetCall(): Record<string, unknown> | undefined {
    const call = mocks.txSet.mock.calls.find((c: any[]) => c[0]?.path?.includes('QualityClaims'));
    return call ? call[1] : undefined;
  }

  it('(d) 원천 stepDoc 의 branch_uid 가 QualityClaims 에 기록된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', branch_uid: 'B-USER' },
    });
    mocks.txGet.mockResolvedValue({
      exists: true,
      data: () => ({ totalQty: 100, completedQty: 0, scrapQty: 0, branch_uid: 'B-ROUT' }),
    });

    const req = new NextRequest('http://localhost/api/production/routing', {
      method: 'POST',
      body: JSON.stringify({ stepId: 'step_1', scrapQty: 5 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const claim = getClaimSetCall();
    expect(claim?.branch_uid).toBe('B-ROUT');
  });

  it('(a) 원천에 지점 없으면 작성자 branch_uid B-USER 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', branch_uid: 'B-USER' },
    });
    mocks.txGet.mockResolvedValue({
      exists: true,
      data: () => ({ totalQty: 100, completedQty: 0, scrapQty: 0 }),
    });

    const req = new NextRequest('http://localhost/api/production/routing', {
      method: 'POST',
      body: JSON.stringify({ stepId: 'step_1', scrapQty: 5 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const claim = getClaimSetCall();
    expect(claim?.branch_uid).toBe('B-USER');
  });

  it('(b) 원천/작성자 모두 지점 없으면 HQ 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A' },
    });
    mocks.txGet.mockResolvedValue({
      exists: true,
      data: () => ({ totalQty: 100, completedQty: 0, scrapQty: 0 }),
    });

    const req = new NextRequest('http://localhost/api/production/routing', {
      method: 'POST',
      body: JSON.stringify({ stepId: 'step_1', scrapQty: 5 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const claim = getClaimSetCall();
    expect(claim?.branch_uid).toBe('HQ');
  });

  it('(f) 수량 0 거절(400) -> QualityClaims 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A' },
    });

    const req = new NextRequest('http://localhost/api/production/routing', {
      method: 'POST',
      body: JSON.stringify({ stepId: 'step_1', scrapQty: 0 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.txSet).not.toHaveBeenCalled();
  });
});
