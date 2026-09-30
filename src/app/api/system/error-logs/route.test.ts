import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  docGet: vi.fn(),
  docSet: vi.fn(),
  docUpdate: vi.fn(),
  doc: vi.fn(),
  collection: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  adminApp: {},
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: vi.fn((val) => ({ _increment: val })),
  },
}));

import { POST } from './route';

describe('POST /api/system/error-logs', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.doc.mockReturnValue({
      get: mocks.docGet.mockResolvedValue({ exists: false }),
      set: mocks.docSet.mockResolvedValue(undefined),
      update: mocks.docUpdate.mockResolvedValue(undefined),
    });

    mocks.collection.mockReturnValue({
      doc: mocks.doc,
    });

    mocks.getAdminDb.mockReturnValue({
      collection: mocks.collection,
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'test-user-1',
      userData: { company_code: 'COMP_A' },
    });

    mocks.checkRateLimit.mockResolvedValue({
      success: true,
      limit: 100,
      remaining: 99,
      reset: 3600,
    });
  });

  it('🔴 시험 5: 인증 실패 시 401 반환 및 Firestore 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 401,
      error: 'Unauthorized: 유효한 인증 정보가 없습니다',
    });

    const req = new NextRequest('http://localhost:3000/api/system/error-logs', {
      method: 'POST',
      body: JSON.stringify({ message: 'Crash occurred', stack: 'at foo.ts:1' }),
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toContain('Unauthorized');
    // Firestore 쓰기 0회 단언
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
    expect(mocks.docUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.getAdminDb).toHaveBeenCalledTimes(0);
  });

  it('🔴 시험 6: 레이트리밋 초과 시 429 반환 및 Firestore 쓰기 0회', async () => {
    mocks.checkRateLimit.mockResolvedValue({
      success: false,
      limit: 100,
      remaining: 0,
      reset: 3600,
    });

    const req = new NextRequest('http://localhost:3000/api/system/error-logs', {
      method: 'POST',
      body: JSON.stringify({ message: 'Crash occurred' }),
    });

    const res = await POST(req);

    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.error).toBe('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.');
    // Firestore 쓰기 0회 단언
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
    expect(mocks.docUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.getAdminDb).toHaveBeenCalledTimes(0);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('errlog_test-user-1', 100, 3600);
  });

  it('정상 동작: 인증 및 레이트리밋 통과 시 200 반환 및 Firestore에 로그 기록', async () => {
    const req = new NextRequest('http://localhost:3000/api/system/error-logs', {
      method: 'POST',
      body: JSON.stringify({
        message: 'Client error message',
        stack: 'Error at Component.tsx:10',
        url: 'http://localhost:3000/dashboard',
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mocks.docSet).toHaveBeenCalledTimes(1);
    expect(mocks.docUpdate).toHaveBeenCalledTimes(0);
  });

  it('본문 company_code·user_id 위조 → 저장값은 토큰 값', async () => {
    const req = new NextRequest('http://localhost:3000/api/system/error-logs', {
      method: 'POST',
      body: JSON.stringify({ message: 'x', url: 'http://localhost:3000/a', company_code: 'EVIL_CO', user_id: 'evil-user' }),
    });
    expect((await POST(req)).status).toBe(200);
    const saved = mocks.docSet.mock.calls[0][0];
    expect(saved.company_code).toBe('COMP_A');
    expect(saved.user_id).toBe('test-user-1');
  });
});
