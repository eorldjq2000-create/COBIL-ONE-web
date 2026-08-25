import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkCustomerCreditLimit } from '@/lib/sales/creditLimitGuard';
import { calculateTieredPrice } from '@/lib/sales/priceBookEngine';
import { POST as handleConvertToOrder } from './quotes/convert-to-order/route';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('Sales Enterprise Features - Credit Limit, Price Book, Quote-to-Order Conversion', () => {
  let mockAdminDb: any;
  let mockDocSnap: any;
  let mockDocRef: any;

  beforeEach(() => {
    vi.clearAllMocks();

    (verifyUser as any).mockResolvedValue({
      userData: {
        uid: 'USER-SALES',
        user_name: '영업대표',
        company_code: 'COMP-001',
      },
    });

    mockDocSnap = {
      exists: true,
      data: vi.fn(() => ({
        credit_limit: 10000000, // 1,000만원
        ar_balance: 3000000,    // 300만원 미수금
        current_seq: 5,
      })),
    };

    mockDocRef = {
      id: 'ORDER-101',
      get: vi.fn().mockResolvedValue(mockDocSnap),
      set: vi.fn().mockResolvedValue(true),
    };

    mockAdminDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue(mockDocRef),
          }),
        }),
      }),
      runTransaction: vi.fn().mockImplementation(async (cb: any) =>
        cb({
          get: vi.fn().mockResolvedValue(mockDocSnap),
          set: vi.fn(),
        })
      ),
    };

    (getAdminDb as any).mockReturnValue(mockAdminDb);
  });

  it('신용한도 이내 주문은 허용(allowed: true)된다', async () => {
    const res = await checkCustomerCreditLimit({
      company_code: 'COMP-001',
      customerId: 'CUST-001',
      orderAmount: 5000000, // 300만 + 500만 = 800만 <= 1000만
    });

    expect(res.allowed).toBe(true);
    expect(res.availableCredit).toBe(7000000);
  });

  it('신용한도를 초과하는 주문은 차단(allowed: false)된다', async () => {
    const res = await checkCustomerCreditLimit({
      company_code: 'COMP-001',
      customerId: 'CUST-001',
      orderAmount: 8000000, // 300만 + 800만 = 1100만 > 1000만
    });

    expect(res.allowed).toBe(false);
    expect(res.exceededAmount).toBe(1000000);
    expect(res.message).toContain('신용 한도 초과');
  });

  it('고객사 등급별 단가표(Price Book)가 정확히 할인율을 적용한다', () => {
    const vipResult = calculateTieredPrice({
      basePrice: 100000,
      customerGrade: 'VIP', // 20% 할인
      qty: 10,
    });
    expect(vipResult.finalUnitPrice).toBe(80000);
    expect(vipResult.totalAmount).toBe(800000);

    const silverResult = calculateTieredPrice({
      basePrice: 100000,
      customerGrade: 'SILVER', // 10% 할인
      qty: 5,
    });
    expect(silverResult.finalUnitPrice).toBe(90000);
  });

  it('견적서에서 수주로 원터치 전환 시 예상 마진율(%)을 정확히 산출한다', async () => {
    const req = new Request('http://localhost/api/sales/quotes/convert-to-order', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: 'CUST-001',
        customer_name: '(주)코빌파트너스',
        items: [
          { matCode: 'ITEM-A', itemName: '고성능 제어기', unitPrice: 100000, estimatedCost: 60000, qty: 10 },
        ],
      }),
    });

    const res = await handleConvertToOrder(req as any);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.marginAnalysis.totalSalesAmount).toBe(1000000);
    expect(json.marginAnalysis.totalEstimatedCost).toBe(600000);
    expect(json.marginAnalysis.estimatedGrossProfit).toBe(400000);
    expect(json.marginAnalysis.profitMarginPercent).toBe(40); // 40% 마진
  });
});
