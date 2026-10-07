import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.adminDb,
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: mocks.checkCompanyModules,
}));

import { GET, POST } from './route';

describe('/api/scm/price-master MFA & Auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
  });

  it('POST: OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ set: setMock })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/scm/price-master', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        item_id: 'ITEM-1',
        item_name: '볼트',
        vendor_id: 'VEND-1',
        vendor_name: '공급사',
        contract_unit_price: 150,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('MFA_REQUIRED');
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('POST: OTP 등록 사용자 + claim 일치 → 200 및 계약 저장', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000, mfa_auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((colName: string) => {
          if (colName === 'Clients') {
            return {
              doc: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  exists: true,
                  data: () => ({ name: '공급사', client_name: '공급사' }),
                }),
              })),
            };
          }
          return {
            doc: vi.fn(() => ({ id: 'contract-123', set: setMock })),
          };
        }),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/scm/price-master', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        item_id: 'ITEM-1',
        item_name: '볼트',
        vendor_id: 'VEND-1',
        vendor_name: '공급사',
        contract_unit_price: 150,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(expect.objectContaining({
      created_by: 'staff-1',
      contract_unit_price: 150,
      item_id: 'ITEM-1',
    }));
  });

  it('GET: OTP 미등록 사용자 → 200 정상 조회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ docs: [] }),
            })),
            get: vi.fn().mockResolvedValue({ docs: [] }),
          })),
          limit: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ docs: [] }),
          })),
          get: vi.fn().mockResolvedValue({ docs: [] }),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/scm/price-master?item_id=ITEM-1', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it('POST: 구독 미보유(checkCompanyModules=false) → 403 MODULE_NOT_SUBSCRIBED 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000, mfa_auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });
    mocks.checkCompanyModules.mockResolvedValue(false);
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ set: setMock })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/scm/price-master', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        item_id: 'ITEM-1',
        item_name: '볼트',
        vendor_id: 'VEND-1',
        vendor_name: '공급사',
        contract_unit_price: 150,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('MODULE_NOT_SUBSCRIBED');
    expect(setMock).toHaveBeenCalledTimes(0);
  });
});
