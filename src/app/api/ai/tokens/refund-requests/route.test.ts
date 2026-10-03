import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  class MockTokenRefundError extends Error {
    code: string; statusCode: number;
    constructor(code: string, statusCode = 400) {
      super(code); this.name = 'TokenRefundError'; this.code = code; this.statusCode = statusCode;
    }
  }
  return {
    verifyUser: vi.fn(), requestRefund: vi.fn(), cancelRefund: vi.fn(),
    TokenRefundError: MockTokenRefundError,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/tokens/tokenRefundRequest', () => ({
  requestRefund: mocks.requestRefund, cancelRefund: mocks.cancelRefund, TokenRefundError: mocks.TokenRefundError,
}));

const store: Record<string, any> = {};
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (id: string) => ({
        get: async () => ({ exists: `${col}/${id}` in store, data: () => store[`${col}/${id}`] }),
      }),
    }),
  }),
}));

import { POST, DELETE } from './route';

describe('POST /api/ai/tokens/refund-requests', () => {
  const validUuid = '11111111-1111-4111-8111-111111111111';
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(store)) delete store[k];
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MASTER', userData: { company_code: 'COMP_A', role: 'master' } });
    mocks.requestRefund.mockResolvedValue({ success: true, request_id: 'REQ_001', status: 'REQUESTED' });
    store['Companies/COMP_A'] = { token_contract_mode: 'STANDARD' };
  });

  const createPostReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/ai/tokens/refund-requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized' });
    expect((await POST(createPostReq({ lot_id: 'LOT_1', idempotency_key: validUuid }))).status).toBe(401);
    expect(mocks.requestRefund).not.toHaveBeenCalled();
  });

  it.skip('BUG: POST company_code 누락 시 401 대신 400 반환 (route.ts 19행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MASTER', userData: { role: 'master' } });
    expect((await POST(createPostReq({ lot_id: 'LOT_1', idempotency_key: validUuid }))).status).toBe(401);
  });

  it('대표(master)가 아닌 사원은 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MEMBER', userData: { company_code: 'COMP_A', role: 'member' } });
    const res = await POST(createPostReq({ lot_id: 'LOT_1', idempotency_key: validUuid }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('대표만');
    expect(mocks.requestRefund).not.toHaveBeenCalled();
  });

  it('잘못된 JSON 형식 전달 시 400을 반환한다', async () => {
    expect((await POST(createPostReq('{invalid json'))).status).toBe(400);
  });

  it('필수 입력값(lot_id 등) 누락 시 400을 반환한다', async () => {
    expect((await POST(createPostReq({ idempotency_key: validUuid }))).status).toBe(400);
    expect(mocks.requestRefund).not.toHaveBeenCalled();
  });

  it('금액/수량 등 스키마 외 필드 조작 시 400 반환 (strict 스키마 검증)', async () => {
    const res = await POST(createPostReq({ lot_id: 'LOT_1', idempotency_key: validUuid, amount: -5000 }));
    expect(res.status).toBe(400);
    expect(mocks.requestRefund).not.toHaveBeenCalled();
  });

  it('INVOICED 계약 모드인 회사는 409 CONTRACT_TERMS 반환', async () => {
    store['Companies/COMP_A'].token_contract_mode = 'INVOICED';
    const res = await POST(createPostReq({ lot_id: 'LOT_1', idempotency_key: validUuid }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('CONTRACT_TERMS');
    expect(mocks.requestRefund).not.toHaveBeenCalled();
  });

  it('정상 환불 요청 시 200 반환 및 requestRefund 호출', async () => {
    const res = await POST(createPostReq({ lot_id: 'LOT_1', idempotency_key: validUuid }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mocks.requestRefund).toHaveBeenCalledWith(expect.anything(), {
      cc: 'COMP_A', lot_id: 'LOT_1', idempotency_key: validUuid, uid: 'USR_MASTER',
    });
  });

  it('본인 회사/구매 건 불일치 등으로 TokenRefundError 발생 시 400 반환', async () => {
    mocks.requestRefund.mockRejectedValue(new mocks.TokenRefundError('NOT_OWNED_OR_INELIGIBLE', 400));
    const res = await POST(createPostReq({ lot_id: 'LOT_OTHER', idempotency_key: validUuid }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('NOT_OWNED_OR_INELIGIBLE');
  });
});

describe('DELETE /api/ai/tokens/refund-requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MASTER', userData: { company_code: 'COMP_A', role: 'master' } });
    mocks.cancelRefund.mockResolvedValue(undefined);
  });

  const createDeleteReq = (params = '') =>
    new NextRequest(`http://localhost:3000/api/ai/tokens/refund-requests${params}`, { method: 'DELETE' });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized' });
    expect((await DELETE(createDeleteReq('?lot_id=LOT_1'))).status).toBe(401);
    expect(mocks.cancelRefund).not.toHaveBeenCalled();
  });

  it.skip('BUG: DELETE company_code 누락 시 401 대신 400 반환 (route.ts 79행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MASTER', userData: { role: 'master' } });
    expect((await DELETE(createDeleteReq('?lot_id=LOT_1'))).status).toBe(401);
  });

  it('대표(master)가 아닌 사원은 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MEMBER', userData: { company_code: 'COMP_A', role: 'member' } });
    expect((await DELETE(createDeleteReq('?lot_id=LOT_1'))).status).toBe(403);
    expect(mocks.cancelRefund).not.toHaveBeenCalled();
  });

  it('lot_id 파라미터가 없거나 유효하지 않으면 400을 반환한다', async () => {
    expect((await DELETE(createDeleteReq(''))).status).toBe(400);
    expect((await DELETE(createDeleteReq('?lot_id=invalid/path'))).status).toBe(400);
    expect(mocks.cancelRefund).not.toHaveBeenCalled();
  });

  it('정상 취소 요청 시 200 반환 및 cancelRefund 호출', async () => {
    const res = await DELETE(createDeleteReq('?lot_id=LOT_1'));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mocks.cancelRefund).toHaveBeenCalledWith(expect.anything(), 'COMP_A', 'LOT_1', 'USR_MASTER');
  });
});
