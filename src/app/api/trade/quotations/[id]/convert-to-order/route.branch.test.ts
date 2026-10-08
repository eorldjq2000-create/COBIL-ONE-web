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

describe('POST convert-to-order branch_uid test (BR-D3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateDocNumber.mockResolvedValue('SO-202610-00001');
    mocks.mockDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ id: 'new-so-id' })),
        })),
      })),
    });
  });

  const validQuotation = {
    status: 'APPROVED',
    client_name: '고객사',
    total_amount: 10000,
    valid_until: '2099-12-31',
    items: [{ item_id: 'i1', qty: 1, unit_price: 10000 }],
  };

  it('(d) 원천 quotation 의 branch_uid 가 우선된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP-A', branch_uid: 'B-ACTOR' },
    });
    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => ({ ...validQuotation, branch_uid: 'B-SOURCE' }),
    });

    const req = new NextRequest('http://localhost/api/trade/quotations/q1/convert-to-order', {
      method: 'POST',
      body: JSON.stringify({ branch_uid: 'ATTACKER' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'q1' }) });
    expect(res.status).toBe(200);

    const setCalls = mocks.mockTransaction.set.mock.calls;
    expect(setCalls.length).toBe(1);
    const orderData = setCalls[0][1];
    expect(orderData.branch_uid).toBe('B-SOURCE');
  });

  it('(a) 원천에 지점 없고 작성자에 branch_uid 가 있으면 작성자 지점 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP-A', branch_uid: 'B-ACTOR' },
    });
    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => validQuotation,
    });

    const req = new NextRequest('http://localhost/api/trade/quotations/q1/convert-to-order', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'q1' }) });
    expect(res.status).toBe(200);

    const orderData = mocks.mockTransaction.set.mock.calls[0][1];
    expect(orderData.branch_uid).toBe('B-ACTOR');
  });

  it('(b) 원천/작성자 모두 지점 없으면 HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => validQuotation,
    });

    const req = new NextRequest('http://localhost/api/trade/quotations/q1/convert-to-order', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'q1' }) });
    expect(res.status).toBe(200);

    const orderData = mocks.mockTransaction.set.mock.calls[0][1];
    expect(orderData.branch_uid).toBe('HQ');
  });

  it('(f) 반려된 견적서 거절(409) -> 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => ({ ...validQuotation, status: 'REJECTED' }),
    });

    const req = new NextRequest('http://localhost/api/trade/quotations/q1/convert-to-order', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'q1' }) });
    expect(res.status).toBe(409);
    expect(mocks.mockTransaction.set).not.toHaveBeenCalled();
  });
});
