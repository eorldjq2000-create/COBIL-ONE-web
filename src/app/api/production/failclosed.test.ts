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

import { POST as routingPost } from './routing/route';
import { POST as flushShotsPost } from './flush-shots/route';
import { POST as edi856Post } from '../scm/edi856/sftp/route';

describe('SEC-BYPASS: Fail-closed on permission check throw', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('routing: checkWritePermission throw 시 403 반환 및 트랜잭션/쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'operator-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockRejectedValue(new Error('Firestore connection error'));

    const runTransactionMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      runTransaction: runTransactionMock,
      collection: vi.fn(),
    });

    const res = await routingPost(
      new NextRequest('http://localhost:3000/api/production/routing', {
        method: 'POST',
        body: JSON.stringify({
          stepId: 'STEP-01',
          goodQty: 10,
        }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('권한 확인 실패');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('flush-shots: checkWritePermission throw 시 403 반환 및 배치 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'operator-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockRejectedValue(new Error('Firestore connection error'));

    const batchCommitMock = vi.fn();
    const batchMock = vi.fn(() => ({
      update: vi.fn(),
      commit: batchCommitMock,
    }));
    mocks.getAdminDb.mockReturnValue({
      batch: batchMock,
      collection: vi.fn(),
    });

    const res = await flushShotsPost(
      new NextRequest('http://localhost:3000/api/production/flush-shots', {
        method: 'POST',
        body: JSON.stringify({
          shots: { EQ1: 5 },
        }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('권한 확인 실패');
    expect(batchMock).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('edi856: checkWritePermission throw 시 403 반환 및 전송/쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'operator-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockRejectedValue(new Error('Firestore connection error'));

    const docMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      doc: docMock,
    });

    const res = await edi856Post(
      new NextRequest('http://localhost:3000/api/scm/edi856/sftp', {
        method: 'POST',
        body: JSON.stringify({
          orderId: 'ORD-01',
        }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('권한 확인 실패');
    expect(docMock).toHaveBeenCalledTimes(0);
  });
});
