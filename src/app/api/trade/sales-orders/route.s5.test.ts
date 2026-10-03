import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createOrder: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/services/sales.service', () => ({
  SalesService: {
    createOrder: mocks.createOrder,
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(),
  getAdminDb: vi.fn(() => ({})),
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './route';

const validPayload = {
  idempotency_key: '11111111-1111-4111-8111-111111111111',
  client_id: 'client-1',
  client_name: '고객사A',
  branch_id: '본사',
  delivery_date: '2026-10-15',
  items: [
    {
      item_id: 'item-1',
      item_name: '테스트 품목',
      quantity: 10,
      price: 1000,
    },
  ],
};

function createPostReq(body: unknown) {
  return new NextRequest('http://localhost/api/trade/sales-orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/trade/sales-orders — S5 에러 핸들링 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
  });

  it('PRICE_CHANGED 오류 발생 시 409 응답과 최신 단가 정보를 반환한다', () => {
    return (async () => {
      const err = new Error('[품목A] 단가가 변경되었습니다.') as any;
      err.code = 'PRICE_CHANGED';
      err.itemName = '품목A';
      err.latestPrice = 1500;
      err.latestVersion = 3;
      mocks.createOrder.mockRejectedValue(err);

      const res = await POST(createPostReq(validPayload));
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('PRICE_CHANGED');
      expect(data.itemName).toBe('품목A');
      expect(data.latestPrice).toBe(1500);
      expect(data.latestVersion).toBe(3);
    })();
  });

  it('CLIENT_NOT_FOUND 오류 발생 시 404 응답을 반환한다', () => {
    return (async () => {
      const err = new Error('비활성화되었거나 삭제된 거래처입니다.') as any;
      err.code = 'CLIENT_NOT_FOUND';
      mocks.createOrder.mockRejectedValue(err);

      const res = await POST(createPostReq(validPayload));
      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.code).toBe('CLIENT_NOT_FOUND');
    })();
  });

  it('AMOUNT_OVERFLOW 또는 INVALID_PRICE 오류 발생 시 400 응답을 반환한다', () => {
    return (async () => {
      const err = new Error('단가 또는 수량이 올바르지 않습니다.') as any;
      err.code = 'AMOUNT_OVERFLOW';
      mocks.createOrder.mockRejectedValue(err);

      const res = await POST(createPostReq(validPayload));
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('AMOUNT_OVERFLOW');
    })();
  });

  it('정상 요청 시 200 응답과 orderId를 반환한다', () => {
    return (async () => {
      mocks.createOrder.mockResolvedValue('order-123');

      const res = await POST(createPostReq(validPayload));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.orderId).toBe('order-123');
    })();
  });
});
