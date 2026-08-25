import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkCustomerCreditLimit } from './creditLimitGuard';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('checkCustomerCreditLimit', () => {
  let mockGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGet = vi.fn();
    (getAdminDb as any).mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({
              get: mockGet,
            }),
          }),
        }),
      }),
    });
  });

  it('필수 파라미터 누락 시 예외를 던진다', async () => {
    await expect(
      checkCustomerCreditLimit({
        company_code: '',
        customerId: 'cust_01',
        orderAmount: 1000,
      })
    ).rejects.toThrow('company_code and customerId are required.');
  });

  it('신용 한도가 0이거나 미설정된 경우 무조건 승인한다', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({
        credit_limit: 0,
        ar_balance: 5000000,
      }),
    });

    const result = await checkCustomerCreditLimit({
      company_code: 'TEST_CO',
      customerId: 'cust_01',
      orderAmount: 2000000,
    });

    expect(result.allowed).toBe(true);
    expect(result.availableCredit).toBe(Infinity);
    expect(result.exceededAmount).toBe(0);
  });

  it('신용 한도 내의 주문은 정상 승인된다', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({
        credit_limit: 10000000, // 1000만원 한도
        ar_balance: 4000000,   // 미수금 400만원
      }),
    });

    const result = await checkCustomerCreditLimit({
      company_code: 'TEST_CO',
      customerId: 'cust_01',
      orderAmount: 3000000, // 주문 300만원 (합산 700만원 <= 1000만원)
    });

    expect(result.allowed).toBe(true);
    expect(result.totalExposure).toBe(7000000);
    expect(result.availableCredit).toBe(6000000);
    expect(result.exceededAmount).toBe(0);
  });

  it('신용 한도를 초과하는 주문은 차단되고 초과 금액이 정확히 계산된다', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({
        credit_limit: 5000000,  // 500만원 한도
        ar_balance: 4000000,    // 미수금 400만원
      }),
    });

    const result = await checkCustomerCreditLimit({
      company_code: 'TEST_CO',
      customerId: 'cust_01',
      orderAmount: 2000000, // 주문 200만원 (합산 600만원 > 500만원)
    });

    expect(result.allowed).toBe(false);
    expect(result.totalExposure).toBe(6000000);
    expect(result.exceededAmount).toBe(1000000);
    expect(result.message).toContain('신용 한도 초과');
  });
});
