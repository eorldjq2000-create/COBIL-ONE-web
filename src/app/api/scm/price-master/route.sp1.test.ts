import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  checkWritePermission: vi.fn(),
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

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { GET, POST } from './route';

describe('/api/scm/price-master SP1 Server Specifications', () => {
  const setMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((col: string) => {
          if (col === 'Clients') {
            return {
              doc: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  exists: true,
                  data: () => ({ name: '실제공급사명', is_deleted: false }),
                }),
              })),
            };
          }
          return {
            doc: vi.fn(() => ({ id: 'new-contract-id', set: setMock })),
            where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
            limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
          };
        }),
      })),
    });
  });

  const makePostReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/scm/price-master', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify(body),
    });

  it('1. 권한 없음: staff + checkWritePermission false → 403 및 set 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'staff' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(makePostReq({ item_id: 'IT-1', vendor_id: 'V-1', contract_unit_price: 100 }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canManageWarehouse');
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('2. 거래처 없음: Clients 문서 없음 → 400 및 set 0회', async () => {
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })),
        })),
      })),
    });

    const res = await POST(makePostReq({ item_id: 'IT-1', vendor_id: 'V-NONE', contract_unit_price: 100 }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('거래처를 찾을 수 없습니다.');
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('3. is_deleted 거래처 → 400', async () => {
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ is_deleted: true }) }),
          })),
        })),
      })),
    });

    const res = await POST(makePostReq({ item_id: 'IT-1', vendor_id: 'V-DEL', contract_unit_price: 100 }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('거래처를 찾을 수 없습니다.');
  });

  it('4. 단가 검증: 0, -1, "abc" → 400', async () => {
    for (const p of [0, -1, 'abc']) {
      const res = await POST(makePostReq({ item_id: 'IT-1', vendor_id: 'V-1', contract_unit_price: p }));
      expect(res.status).toBe(400);
    }
  });

  it('5. moq 1.5 → 400', async () => {
    const res = await POST(makePostReq({ item_id: 'IT-1', vendor_id: 'V-1', contract_unit_price: 100, moq: 1.5 }));
    expect(res.status).toBe(400);
  });

  it('6. valid_to < valid_from → 400', async () => {
    const res = await POST(makePostReq({
      item_id: 'IT-1', vendor_id: 'V-1', contract_unit_price: 100,
      valid_from: '2026-10-10', valid_to: '2026-10-09',
    }));
    expect(res.status).toBe(400);
  });

  it('7. 통화 "XYZ" → 400', async () => {
    const res = await POST(makePostReq({ item_id: 'IT-1', vendor_id: 'V-1', contract_unit_price: 100, currency: 'XYZ' }));
    expect(res.status).toBe(400);
  });

  it('8. 정상: vendor_name=거래처 문서 이름(요청값 무시), valid_to null, item_name 없으면 item_id', async () => {
    const res = await POST(makePostReq({
      item_id: 'IT-999',
      vendor_id: 'V-1',
      vendor_name: '무시될이름',
      contract_unit_price: 250,
    }));
    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(expect.objectContaining({
      item_id: 'IT-999',
      item_name: 'IT-999',
      vendor_name: '실제공급사명',
      valid_to: null,
      contract_unit_price: 250,
    }));
  });

  it('9. GET: quantity 0 → 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/scm/price-master?item_id=IT-1&quantity=0', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(400);
  });
});
