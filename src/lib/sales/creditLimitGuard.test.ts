import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkCustomerCreditLimit } from './creditLimitGuard';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('checkCustomerCreditLimit', () => {
  let mockClientGet: ReturnType<typeof vi.fn>;
  let mockReceivablesGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockClientGet = vi.fn();
    mockReceivablesGet = vi.fn();

    const mockWhere = vi.fn(() => ({
      get: mockReceivablesGet,
    }));

    const mockClientsDoc = vi.fn(() => ({
      get: mockClientGet,
    }));

    const mockCompanyDoc = vi.fn(() => ({
      collection: vi.fn((subCol: string) => {
        if (subCol === 'Clients') {
          return { doc: mockClientsDoc };
        }
        if (subCol === 'clientReceivables') {
          return { where: mockWhere };
        }
        return { doc: vi.fn(() => ({ get: vi.fn() })) };
      }),
    }));

    vi.mocked(getAdminDb).mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Companies') {
          return { doc: mockCompanyDoc };
        }
        return { doc: vi.fn() };
      }),
    } as unknown as ReturnType<typeof getAdminDb>);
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
    mockClientGet.mockResolvedValue({
      exists: true,
      data: () => ({
        credit_limit: 0,
      }),
    });
    mockReceivablesGet.mockResolvedValue({
      docs: [
        {
          data: () => ({
            type: 'SALE',
            amount: 5000000,
          }),
        },
      ],
    });

    const result = await checkCustomerCreditLimit({
      company_code: 'TEST_CO',
      customerId: 'cust_01',
      orderAmount: 2000000,
    });

    expect(result.allowed).toBe(true);
    expect(result.availableCredit).toBe(null);
    expect(result.exceededAmount).toBe(0);
  });

  it('신용 한도 내의 주문은 정상 승인된다', async () => {
    mockClientGet.mockResolvedValue({
      exists: true,
      data: () => ({
        credit_limit: 10000000, // 1000만원 한도
      }),
    });
    mockReceivablesGet.mockResolvedValue({
      docs: [
        {
          data: () => ({
            type: 'SALE',
            amount: 4000000, // 미수금 400만원
          }),
        },
      ],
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
    mockClientGet.mockResolvedValue({
      exists: true,
      data: () => ({
        credit_limit: 5000000, // 500만원 한도
      }),
    });
    mockReceivablesGet.mockResolvedValue({
      docs: [
        {
          data: () => ({
            type: 'SALE',
            amount: 4000000, // 미수금 400만원
          }),
        },
      ],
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
