import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, PUT } from './route';

describe('API /api/companies/profile - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-admin',
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
  });

  function makeReq(method: 'GET' | 'PUT', body?: unknown) {
    return new NextRequest('http://localhost:3000/api/companies/profile', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('GET: masks internal error details on 500 and returns Korean fallback message', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockRejectedValue(new Error('INTERNAL_DETAIL_7f3a: firestore read failed')),
        })),
      })),
    });

    const res = await GET(makeReq('GET'));
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('회사 프로필 조회 중 서버 오류가 발생했습니다.');
  });

  it('PUT: masks internal error details on 500 and returns Korean fallback message', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          update: vi.fn().mockRejectedValue(new Error('INTERNAL_DETAIL_7f3a: firestore write failed')),
        })),
      })),
    });

    const res = await PUT(makeReq('PUT', {
      company_name: '테스트 회사',
      biz_no: '123-45-67890',
    }));
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('회사 프로필 수정 중 서버 오류가 발생했습니다.');
  });
});
