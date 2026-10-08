import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const mockTransaction = {
    get: vi.fn(),
    set: vi.fn(),
    update: vi.fn(),
  };

  const mockDb = {
    collection: vi.fn(),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
  };

  return {
    verifyUser: vi.fn(),
    generateDocNumber: vi.fn(),
    mockTransaction,
    mockDb,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: mocks.mockDb,
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: vi.fn(async () => true),
}));

import { POST } from './route';

describe('POST /api/trade/quotations/[id]/convert-to-order', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateDocNumber.mockResolvedValue('SO-202609-00001');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'company-a' },
    });
  });

  it('1. 같은 견적서를 두 번 전환 요청 시 두 번째는 409를 반환하고 수주는 1건만 생성된다', async () => {
    let quotationData: any = {
      status: 'APPROVED',
      client_name: '테스트고객',
      total_amount: 100000,
      valid_until: '2099-12-31',
      items: [{ item_id: 'i-1', item_name: '품목1', qty: 2, unit_price: 50000, total_amount: 100000 }],
    };

    mocks.mockTransaction.get.mockImplementation(async () => ({
      exists: true,
      data: () => quotationData,
    }));

    mocks.mockTransaction.set.mockImplementation(() => {});
    mocks.mockTransaction.update.mockImplementation((_ref: any, updateData: any) => {
      quotationData = { ...quotationData, ...updateData };
    });

    const mockSalesOrderDocRef = { id: 'sales-order-1' };
    const mockQuotationDocRef = { id: 'quote-1' };

    mocks.mockDb.collection.mockImplementation((name: string) => ({
      doc: (id?: string) => ({
        _path: `${name}/${id || 'auto'}`,
        collection: (subName: string) => ({
          _path: `${name}/${id}/${subName}`,
          doc: (subId?: string) => {
            if (subName === 'SalesOrders') return mockSalesOrderDocRef;
            if (subName === 'Quotations') return mockQuotationDocRef;
            return { id: subId || 'auto' };
          },
        }),
      }),
    }));

    // 첫 번째 전환 시도
    const req1 = new NextRequest('http://localhost:3000/api/trade/quotations/quote-1/convert-to-order', {
      method: 'POST',
    });
    const res1 = await POST(req1, { params: Promise.resolve({ id: 'quote-1' }) });

    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    expect(data1.success).toBe(true);
    expect(data1.orderNumber).toBe('SO-202609-00001');
    expect(quotationData.status).toBe('CONVERTED');
    expect(mocks.mockTransaction.set).toHaveBeenCalledTimes(1);

    // 두 번째 전환 시도 (이미 CONVERTED 상태)
    const req2 = new NextRequest('http://localhost:3000/api/trade/quotations/quote-1/convert-to-order', {
      method: 'POST',
    });
    const res2 = await POST(req2, { params: Promise.resolve({ id: 'quote-1' }) });

    expect(res2.status).toBe(409);
    const data2 = await res2.json();
    expect(data2.error).toContain('이미 수주로 전환된');
    // 수주 생성(set)은 여전히 1회만 호출되어 있어야 함
    expect(mocks.mockTransaction.set).toHaveBeenCalledTimes(1);
  });

  it('2. 만료된 견적서(valid_until이 지난 경우) 전환 시도시 409를 반환하고 수주 생성이 차단된다', async () => {
    const expiredQuotationData = {
      status: 'APPROVED',
      client_name: '만려고객',
      total_amount: 50000,
      valid_until: '2020-01-01', // 과거 날짜
      items: [{ item_id: 'i-1', item_name: '품목1', qty: 1, unit_price: 50000, total_amount: 50000 }],
    };

    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => expiredQuotationData,
    });

    mocks.mockDb.collection.mockImplementation(() => ({
      doc: () => ({
        collection: () => ({
          doc: () => ({ id: 'doc-id' }),
        }),
      }),
    }));

    const req = new NextRequest('http://localhost:3000/api/trade/quotations/quote-expired/convert-to-order', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'quote-expired' }) });

    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain('만료');
    expect(mocks.mockTransaction.set).not.toHaveBeenCalled();
    expect(mocks.mockTransaction.update).not.toHaveBeenCalled();
  });

  it('3. 반려된 견적서(status: REJECTED) 전환 시도시 409를 반환하고 수주 생성이 차단된다', async () => {
    const rejectedQuotationData = {
      status: 'REJECTED',
      client_name: '반려고객',
      total_amount: 50000,
      valid_until: '2099-01-01',
      items: [{ item_id: 'i-1', item_name: '품목1', qty: 1, unit_price: 50000, total_amount: 50000 }],
    };

    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => rejectedQuotationData,
    });

    mocks.mockDb.collection.mockImplementation(() => ({
      doc: () => ({
        collection: () => ({
          doc: () => ({ id: 'doc-id' }),
        }),
      }),
    }));

    const req = new NextRequest('http://localhost:3000/api/trade/quotations/quote-rejected/convert-to-order', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'quote-rejected' }) });

    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain('반려');
    expect(mocks.mockTransaction.set).not.toHaveBeenCalled();
  });
});
