import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  awardRfq: vi.fn(),
  createOrder: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/purchase/rfqAward', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    awardRfq: mocks.awardRfq,
  };
});
vi.mock('@/services/purchase.service', () => ({
  PurchaseService: { createOrder: mocks.createOrder },
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

function makeReq(body: any) {
  return new NextRequest('http://localhost/api/trade/rfqs/RFQ_01/award', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('POST /api/trade/rfqs/[id]/award', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'u_buyer',
      userData: { company_code: 'COMP_A', role: 'user' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.awardRfq.mockResolvedValue({
      success: true,
      status: 200,
      body: { success: true, poId: 'PO_001' },
    });
  });

  it('권한 없음: canManageWarehouse false 시 403 거절 (awardRfq 0회, createOrder 0회)', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(makeReq({ vendor_id: 'V_01', expected_date: '2026-11-20' }), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(403);
    expect(mocks.awardRfq).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('거절: expected_date 2026-13-01 형식 오류 시 400 거절 (awardRfq 0회, createOrder 0회)', async () => {
    const res = await POST(makeReq({ vendor_id: 'V_01', expected_date: '2026-13-01' }), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(400);
    expect(mocks.awardRfq).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('거절: 본문에 price·quantity·items·vendor_name 주입 시 .strict() 거절 (awardRfq 0회)', async () => {
    const payloads = [
      { vendor_id: 'V_01', expected_date: '2026-11-20', price: 1000 },
      { vendor_id: 'V_01', expected_date: '2026-11-20', quantity: 10 },
      { vendor_id: 'V_01', expected_date: '2026-11-20', items: [{ item_id: 'ITEM_01' }] },
      { vendor_id: 'V_01', expected_date: '2026-11-20', vendor_name: '악의적이름' },
    ];
    for (const body of payloads) {
      const res = await POST(makeReq(body), { params: Promise.resolve({ id: 'RFQ_01' }) });
      expect(res.status).toBe(400);
    }
    expect(mocks.awardRfq).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('성공: 정상 페이로드 전송 시 200 반환 및 awardRfq 호출', async () => {
    const res = await POST(
      makeReq({ vendor_id: 'V_01', expected_date: '2026-11-20', reason: '최적 납기 조건 만족' }),
      { params: Promise.resolve({ id: 'RFQ_01' }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ success: true, poId: 'PO_001' });
    expect(mocks.awardRfq).toHaveBeenCalledWith(
      expect.objectContaining({
        cc: 'COMP_A',
        rfqId: 'RFQ_01',
        vendorId: 'V_01',
        expectedDate: '2026-11-20',
        reason: '최적 납기 조건 만족',
        uid: 'u_buyer',
      })
    );
  });

  it('성공: admin/master/대표 권한은 checkWritePermission 우회하여 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u_admin',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    const res = await POST(makeReq({ vendor_id: 'V_01', expected_date: '2026-11-20' }), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(200);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });

  it('인증 실패 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await POST(makeReq({ vendor_id: 'V_01', expected_date: '2026-11-20' }), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(401);
  });
});
