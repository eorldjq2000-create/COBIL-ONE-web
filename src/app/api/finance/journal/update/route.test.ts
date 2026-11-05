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

  it('payload 에 status, company_code, created_by 필드 주입 시 무시된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    let savedPayload: any = null;
    const mockTx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          status: 'POSTED',
          description: '정상 전표',
          version: 1,
        }),
      }),
      set: vi.fn().mockImplementation((_ref, data) => {
        savedPayload = data;
      }),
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
        payload: {
          description: '적요 수정',
          status: 'DRAFT',
          company_code: 'HACKED_COMP',
          created_by: 'hacker',
          version: 1,
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
    expect(savedPayload.description).toBe('적요 수정');
    expect(savedPayload.status).toBeUndefined();
    expect(savedPayload.company_code).toBeUndefined();
    expect(savedPayload.created_by).toBeUndefined();
    expect(savedPayload.version).toBe(2);
  });

  it('lines 의 차변(debit)과 대변(credit) 합계가 불일치하면 400 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/finance/journal/update', {
      method: 'POST',
      body: JSON.stringify({
        id: 'j_1',
        payload: {
          description: '차대 불일치 전표',
          lines: [
            { account_code: '101', debit: 10000, credit: 0 },
            { account_code: '401', debit: 0, credit: 9000 },
          ],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('차변과 대변');
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('lines가 null이면 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/finance/journal/update', {
      method: 'POST',
      body: JSON.stringify({
        id: 'j_1',
        payload: { lines: null },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('전표 분개 라인이 올바르지 않습니다.');
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('payload 에 total_amount 만 단독 전달 시 허용 키에서 제거되어 저장되지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    let savedPayload: any = null;
    const mockTx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          status: 'DRAFT',
          description: '기존 전표',
          version: 0,
        }),
      }),
      set: vi.fn().mockImplementation((_ref, data) => {
        savedPayload = data;
      }),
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
        payload: { total_amount: 999999 },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(savedPayload.total_amount).toBeUndefined();
    expect(savedPayload.version).toBe(1);
    const resBody = await res.json();
    expect(resBody.version).toBe(1);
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
