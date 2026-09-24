import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/sales/orders/approve', () => {
  const updateSpy = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    updateSpy.mockReset();
  });

  it('1. 사원(canApproveOrders 권한 없음)의 승인 요청은 403을 반환하고 쓰기는 0회이다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'company-a', role: 'staff', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const adminDb = {
      collection: vi.fn(),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/orders/approve', {
      method: 'POST',
      body: JSON.stringify({ orderId: 'ord-1', approve: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('권한');
    expect(adminDb.collection).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('2. 이미 반려된 주문(status: REJECTED)에 대한 승인 요청은 409를 반환하고 쓰기는 0회이다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const mockOrderDoc = {
      exists: true,
      data: () => ({ status: 'REJECTED' }),
    };

    const mockOrderRef = {
      get: vi.fn().mockResolvedValue(mockOrderDoc),
      update: updateSpy,
    };

    const adminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => mockOrderRef),
          })),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/orders/approve', {
      method: 'POST',
      body: JSON.stringify({ orderId: 'ord-1', approve: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain('대기');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('3. 정상 대기 상태(status: PENDING) 주문은 승인되어 200을 반환하고 update가 1회 실행된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const mockOrderDoc = {
      exists: true,
      data: () => ({ status: 'PENDING' }),
    };

    const mockOrderRef = {
      get: vi.fn().mockResolvedValue(mockOrderDoc),
      update: updateSpy.mockResolvedValue(undefined),
    };

    const adminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => mockOrderRef),
          })),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/orders/approve', {
      method: 'POST',
      body: JSON.stringify({ orderId: 'ord-1', approve: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'APPROVED',
        approved_by: 'admin-user',
      })
    );
  });

  it('4. SalesOrders id를 보내면 Orders 컬렉션만 조회하므로 404를 반환하고 쓰기는 0회이다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const mockOrderDoc = {
      exists: false,
    };

    const mockOrderRef = {
      get: vi.fn().mockResolvedValue(mockOrderDoc),
      update: updateSpy,
    };

    const collectionCalls: string[] = [];
    const adminDb = {
      collection: vi.fn((c1: string) => {
        collectionCalls.push(c1);
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((c2: string) => {
              collectionCalls.push(c2);
              return {
                doc: vi.fn(() => mockOrderRef),
              };
            }),
          })),
        };
      }),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/orders/approve', {
      method: 'POST',
      body: JSON.stringify({ orderId: 'sales-order-id-123', approve: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toContain('주문을 찾을 수 없습니다');
    expect(collectionCalls).toContain('Orders');
    expect(collectionCalls).not.toContain('SalesOrders');
    expect(updateSpy).not.toHaveBeenCalled();
  });
});

