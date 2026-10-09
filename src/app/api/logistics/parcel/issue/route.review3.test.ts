import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  issueParcel: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {},
}));

vi.mock('@/services/logistics/parcelIssue', () => ({
  issueParcel: mocks.issueParcel,
}));

import { POST } from './route';

describe('POST /api/logistics/parcel/issue review3 test', () => {
  const validBody = {
    shipment_id: 'ship-1',
    carrier_code: 'CJ',
    recipient: {
      name: '홍길동',
      phone: '01012345678',
      zip: '06234',
      address: '서울 강남구 역삼동 123',
    },
    parcel: {
      item_name: '테스트 상품',
      size: 'M',
    },
    boxes: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP01', branch: 'br-hq', role: 'admin' },
    });
  });

  const makeReq = (bodyStr: string, headers: Record<string, string> = {}) => {
    return new NextRequest('http://localhost:3000/api/logistics/parcel/issue', {
      method: 'POST',
      body: bodyStr,
      headers: { 'content-type': 'application/json', ...headers },
    });
  };

  it('429 속도 한도 초과 시 Retry-After 헤더(숫자 초)가 포함된다', async () => {
    mocks.issueParcel.mockRejectedValue(
      Object.assign(new Error('요청 한도를 초과했습니다.'), {
        status: 429,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSec: 45,
      })
    );

    const req = makeReq(JSON.stringify(validBody), { 'idempotency-key': 'test-idem-429' });
    const res = await POST(req);

    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('45');
    const json = await res.json();
    expect(json.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
