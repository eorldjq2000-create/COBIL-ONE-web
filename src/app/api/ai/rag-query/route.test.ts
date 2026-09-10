import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const verifyUser = vi.fn();
  const runTransaction = vi.fn();
  const compRef = {};
  const doc = vi.fn(() => compRef);
  const collection = vi.fn(() => ({ doc }));
  const adminDb = {
    collection,
    runTransaction,
  };
  const getAdminDb = vi.fn(() => adminDb);

  return {
    verifyUser,
    runTransaction,
    compRef,
    doc,
    collection,
    adminDb,
    getAdminDb,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('/api/ai/rag-query', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'user-1', company_code: 'COMP_A' },
    });
    mocks.runTransaction.mockImplementation(async (callback: any) => {
      const transaction = {
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ ai_token_balance: 100 }),
        }),
        update: vi.fn(),
      };
      return callback(transaction);
    });
  });

  it('7. 인증 실패 시 401을 반환하고 runTransaction 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/ai/rag-query', {
      method: 'POST',
      body: JSON.stringify({ query: '매출 분석', companyId: 'COMP_A' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
  });

  it('8. 🔴 타사 companyId 요청 시 403을 반환하고 runTransaction 0회', async () => {
    const req = new NextRequest('http://localhost/api/ai/rag-query', {
      method: 'POST',
      body: JSON.stringify({ query: '매출 분석', companyId: 'COMP_B' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(403);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
  });

  it('9. 자기 회사 companyId 요청 시 정상 응답 및 토큰 5 차감 1회', async () => {
    const req = new NextRequest('http://localhost/api/ai/rag-query', {
      method: 'POST',
      body: JSON.stringify({ query: '매출 분석', companyId: 'COMP_A' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
  });

  it('10. companyId 없음 시 정상 응답 및 차감 0회 (기존 동작 유지)', async () => {
    const req = new NextRequest('http://localhost/api/ai/rag-query', {
      method: 'POST',
      body: JSON.stringify({ query: '매출 분석' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
  });
});
