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

describe('POST /api/logistics/parcel/issue', () => {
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
    mocks.issueParcel.mockResolvedValue({
      status: 200,
      body: {
        results: [{ issue_id: 'issue-1', state: 'ISSUED', tracking_number: '68912345678' }],
        shipment: { waybills: [] },
      },
    });
  });

  const makeReq = (bodyStr: string, headers: Record<string, string> = {}) => {
    return new NextRequest('http://localhost:3000/api/logistics/parcel/issue', {
      method: 'POST',
      body: bodyStr,
      headers: { 'content-type': 'application/json', ...headers },
    });
  };

  it('본문이 16KB를 초과하면 413 PAYLOAD_TOO_LARGE를 반환한다', async () => {
    const largeStr = 'a'.repeat(16385);
    const req = makeReq(largeStr);
    const res = await POST(req);
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.code).toBe('PAYLOAD_TOO_LARGE');
    expect(json.error).toBeDefined();
  });

  it('인증 실패 시 401 UNAUTHORIZED를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: '인증 실패' });
    const req = makeReq(JSON.stringify(validBody));
    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.code).toBe('UNAUTHORIZED');
  });

  it('JSON 파싱 실패 시 400 INVALID_JSON을 반환한다', async () => {
    const req = makeReq('invalid json{{{');
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_JSON');
  });

  it('입력값 스키마 검증 실패 시 400 INVALID_INPUT을 반환한다', async () => {
    const req = makeReq(JSON.stringify({ ...validBody, boxes: 99 }));
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_INPUT');
  });

  it('정상 발송 시 200과 결과를 반환한다', async () => {
    const req = makeReq(JSON.stringify(validBody), { 'idempotency-key': 'idem-test-key-1' });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.results[0].state).toBe('ISSUED');
  });

  it('서비스에서 404 발생 시 { error, code } 형태의 404를 반환한다', async () => {
    mocks.issueParcel.mockRejectedValue(
      Object.assign(new Error('출하 없음'), { status: 404, code: 'SHIPMENT_NOT_FOUND' })
    );
    const req = makeReq(JSON.stringify(validBody));
    const res = await POST(req);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.code).toBe('SHIPMENT_NOT_FOUND');
    expect(json.error).toBeDefined();
  });

  it('서비스에서 403 발생 시 { error, code } 형태의 403을 반환한다', async () => {
    mocks.issueParcel.mockRejectedValue(
      Object.assign(new Error('권한 없음'), { status: 403, code: 'PARCEL_FORBIDDEN' })
    );
    const req = makeReq(JSON.stringify(validBody));
    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('PARCEL_FORBIDDEN');
  });
});
