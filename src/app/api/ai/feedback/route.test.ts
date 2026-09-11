import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  docSet: vi.fn(),
  doc: vi.fn(),
  collection: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: mocks.collection,
  },
}));

import { POST } from './route';

describe('POST /api/ai/feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.doc.mockReturnValue({
      id: 'feedback-doc-123',
      set: mocks.docSet.mockResolvedValue(undefined),
    });

    mocks.collection.mockReturnValue({
      doc: mocks.doc,
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-feedback-1',
      userData: { company_code: 'COMP_A' },
    });
  });

  it('🔴 시험 7: 인증 실패 시 401 반환 및 Firestore 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 401,
      error: 'Unauthorized: 유효한 인증 정보가 없습니다',
    });

    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'response_quality',
        query: 'What is our Q3 target?',
        response: 'Target is 5M',
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toContain('Unauthorized');
    // 쓰기 0회 단언
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
    expect(mocks.collection).toHaveBeenCalledTimes(0);
  });

  it('회사 범위 불일치 시 403 반환 및 Firestore 쓰기 0회', async () => {
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'response_quality',
        query: 'What is our Q3 target?',
        response: 'Target is 5M',
        company_code: 'COMP_B', // 불일치
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('Forbidden');
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
  });

  it('필수 필드 누락 시 400 반환 및 Firestore 쓰기 0회', async () => {
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'response_quality',
        // query and response missing
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Missing required fields');
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
  });

  it('정상 인증 및 유효한 요청 시 200 반환 및 Firestore 적재', async () => {
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'model_judgment',
        query: 'How to calculate VAT?',
        response: 'Multiply net amount by 0.1',
        reason: 'Very clear explanation',
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.id).toBe('feedback-doc-123');
    expect(mocks.docSet).toHaveBeenCalledTimes(1);
    expect(mocks.docSet).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'model_judgment',
        query: 'How to calculate VAT?',
        response: 'Multiply net amount by 0.1',
        reason: 'Very clear explanation',
        user_id: 'user-feedback-1',
      })
    );
  });
});
