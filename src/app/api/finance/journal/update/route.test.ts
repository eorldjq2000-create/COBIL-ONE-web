import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  runTransaction: vi.fn(),
  doc: vi.fn(),
  collection: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: mocks.collection,
    runTransaction: mocks.runTransaction,
  },
}));

import { POST } from './route';

describe('POST /api/finance/journal/update', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('미인증 요청 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/finance/journal/update', {
      method: 'POST',
      body: JSON.stringify({ id: 'j_1', payload: { description: 'test' } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('사원 (canWriteFinance 권한 없음) → 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'emp_001',
      userData: { company_code: 'COMP_A', role: 'employee' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/finance/journal/update', {
      method: 'POST',
      body: JSON.stringify({
        id: 'j_1',
        payload: { description: '임의 수정' },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteFinance');
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('대상 전표가 이미 승인(APPROVED) 상태이면 409 반환 (수정 금지 및 역분개 안내)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const mockTx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          status: 'APPROVED',
          description: '기존 승인 전표',
          version: 1,
        }),
      }),
      set: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (cb: any) => cb(mockTx));
    mocks.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({}),
        }),
      }),
    });

    const req = new NextRequest('http://localhost/api/finance/journal/update', {
      method: 'POST',
      body: JSON.stringify({
        id: 'j_approved',
        payload: { description: '승인 전표 수정 시도' },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('역분개');
    expect(mockTx.set).not.toHaveBeenCalled();
  });

  it('version 미전송(0)이고 DB가 version: 1이면 409 conflict 에러', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const mockTx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          status: 'DRAFT',
          description: '기존 전표',
          version: 1,
        }),
      }),
      set: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (cb: any) => cb(mockTx));
    mocks.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({}),
        }),
      }),
    });

    const req = new NextRequest('http://localhost/api/finance/journal/update', {
      method: 'POST',
      body: JSON.stringify({
        id: 'j_1',
        payload: { description: '버전 미전송 수정 시도' }, // version 없음 -> 0으로 취급
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('conflict');
    expect(mockTx.set).not.toHaveBeenCalled();
  });
});
