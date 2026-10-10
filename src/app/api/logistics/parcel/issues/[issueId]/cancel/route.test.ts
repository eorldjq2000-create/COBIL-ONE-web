import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  cancelIssue: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/logistics/parcelCancel', () => ({ cancelIssue: mocks.cancelIssue }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: vi.fn(),
  },
}));

import { POST } from './route';

describe('POST /api/logistics/parcel/issues/[issueId]/cancel', () => {
  const validIssueId = 'a'.repeat(64) + '_1';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CO1', branch: 'br-hq', role: 'admin' },
    });
    mocks.cancelIssue.mockResolvedValue({ status: 200, body: { state: 'CANCELED' } });
  });

  const makeReq = (bodyStr: string = '', headers: Record<string, string> = {}) =>
    new NextRequest(`http://localhost:3000/api/logistics/parcel/issues/${validIssueId}/cancel`, {
      method: 'POST',
      body: bodyStr,
      headers: {
        'content-type': 'application/json',
        'Idempotency-Key': 'key-12345678901234',
        ...headers,
      },
    });

  it('본문 4KB 초과 시 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await POST(makeReq('x'.repeat(4097)), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('인증 실패 시 401 UNAUTHORIZED', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: '인증 실패' });
    const res = await POST(makeReq(''), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.code).toBe('UNAUTHORIZED');
  });

  it('issueId 정규식 불일치 시 404 ISSUE_NOT_FOUND', async () => {
    const res = await POST(makeReq(''), { params: Promise.resolve({ issueId: 'invalid-id' }) });
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.code).toBe('ISSUE_NOT_FOUND');
  });

  it('정상 취소 성공 시 200 반환', async () => {
    const res = await POST(makeReq(''), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ state: 'CANCELED' });
    expect(mocks.cancelIssue).toHaveBeenCalled();
  });

  it('cancelIssue에서 409 에러 발생 시 고정 문구 반환', async () => {
    mocks.cancelIssue.mockRejectedValue(Object.assign(new Error('Rejected'), {
      status: 409,
      code: 'CANCEL_REJECTED',
      reason_code: 'ALREADY_PICKED_UP',
    }));

    const res = await POST(makeReq(''), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json).toEqual({
      error: '업체에서 취소를 거부했습니다.',
      code: 'CANCEL_REJECTED',
      reason_code: 'ALREADY_PICKED_UP',
    });
  });
});
