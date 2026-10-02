import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  checkCustomerCreditLimit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: mocks.checkModuleEntitlement,
}));

vi.mock('@/lib/sales/creditLimitGuard', () => ({
  checkCustomerCreditLimit: mocks.checkCustomerCreditLimit,
}));

import { POST } from './route';

describe('POST /api/sales/credit-check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'TEST_CO', role: 'admin' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
  });

  it('인증 실패 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/sales/credit-check', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('영업 모듈 권한이 없을 경우 403을 반환한다', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: '영업 모듈 권한 없음' });
    const req = new NextRequest('http://localhost:3000/api/sales/credit-check', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('client_id 및 customer_id 누락 시 400을 반환한다', async () => {
    const req = new NextRequest('http://localhost:3000/api/sales/credit-check', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('client_id는 필수 필드입니다.');
  });

  it('client_id로 신용한도를 정상 조회한다', async () => {
    mocks.checkCustomerCreditLimit.mockResolvedValue({
      allowed: true,
      creditLimit: 10000000,
      currentArBalance: 2000000,
      requestedAmount: 500000,
      totalExposure: 2500000,
      availableCredit: 8000000,
      exceededAmount: 0,
      message: '신용 한도 검증 통과',
    });

    const req = new NextRequest('http://localhost:3000/api/sales/credit-check', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-100', order_amount: 500000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.checkCustomerCreditLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        company_code: 'TEST_CO',
        clientId: 'client-100',
        customerId: 'client-100',
        orderAmount: 500000,
      })
    );
  });

  it('customer_id로 요청해도 호환되어 조회된다', async () => {
    mocks.checkCustomerCreditLimit.mockResolvedValue({
      allowed: true,
      creditLimit: 0,
      currentArBalance: 0,
      requestedAmount: 100000,
      totalExposure: 100000,
      availableCredit: null,
      exceededAmount: 0,
      message: '한도 미설정',
    });

    const req = new NextRequest('http://localhost:3000/api/sales/credit-check', {
      method: 'POST',
      body: JSON.stringify({ customer_id: 'cust-200' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.checkCustomerCreditLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        company_code: 'TEST_CO',
        clientId: 'cust-200',
        customerId: 'cust-200',
      })
    );
  });
});
