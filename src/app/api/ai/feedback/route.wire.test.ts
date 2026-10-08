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

describe('POST /api/ai/feedback - WIRE1 contract tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.doc.mockReturnValue({
      id: 'feedback-wire-123',
      set: mocks.docSet.mockResolvedValue(undefined),
    });

    mocks.collection.mockReturnValue({
      doc: mocks.doc,
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-wire-auth-123',
      userData: { company_code: 'COMP_WIRE' },
    });
  });

  it('type 이 like 이면 400 반환 및 Firestore 쓰기 0회', async () => {
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'like',
        query: 'test query',
        response: 'test response',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Invalid feedback type');
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
  });

  it('positive 저장 시 company_code와 uid가 인증값으로 저장됨', async () => {
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'positive',
        query: '좋은 답변 요청',
        response: '정확한 답변',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.docSet).toHaveBeenCalledTimes(1);
    expect(mocks.docSet).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'positive',
        query: '좋은 답변 요청',
        response: '정확한 답변',
        user_id: 'user-wire-auth-123',
        company_code: 'COMP_WIRE',
        reason: null,
      })
    );
  });

  it('본문의 user_id "other" 값을 무시하고 authResult.uid 로 저장됨', async () => {
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'positive',
        query: '유저 아이디 무시 검증',
        response: '답변 내용',
        user_id: 'other',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.docSet).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-wire-auth-123',
      })
    );
    const savedData = mocks.docSet.mock.calls[0][0];
    expect(savedData.user_id).not.toBe('other');
    expect(savedData.user_id).toBe('user-wire-auth-123');
  });

  it('5000자 query 는 4000자로 슬라이스되어 저장됨', async () => {
    const longQuery = 'A'.repeat(5000);
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'positive',
        query: longQuery,
        response: '정상 응답',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const savedData = mocks.docSet.mock.calls[0][0];
    expect(savedData.query).toHaveLength(4000);
    expect(savedData.query).toBe('A'.repeat(4000));
  });

  it('reason 300자는 200자로 슬라이스되어 저장됨', async () => {
    const longReason = 'R'.repeat(300);
    const req = new NextRequest('http://localhost:3000/api/ai/feedback', {
      method: 'POST',
      body: JSON.stringify({
        type: 'negative',
        query: '질문',
        response: '부정확한 응답',
        reason: longReason,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const savedData = mocks.docSet.mock.calls[0][0];
    expect(savedData.reason).toHaveLength(200);
    expect(savedData.reason).toBe('R'.repeat(200));
  });
});
