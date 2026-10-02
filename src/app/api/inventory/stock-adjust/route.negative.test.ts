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
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/inventory/stock-adjust negative override', () => {
  let mockTransaction: any;
  let adminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';

    mockTransaction = {
      get: vi.fn().mockResolvedValue({
        empty: false,
        docs: [
          {
            id: 'item-doc-1',
            ref: { id: 'item-doc-1' },
            data: () => ({ sku_code: 'MAT-01', quantity: 3, safety_stock: 5, item_name: '자재A' }),
          },
        ],
      }),
      update: vi.fn(),
      set: vi.fn(),
    };

    const itemsCollection = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    };
    const listDoc = {
      collection: vi.fn().mockReturnValue(itemsCollection),
    };
    const listsCollection = {
      doc: vi.fn().mockReturnValue(listDoc),
    };
    const companyDoc = {
      collection: vi.fn((name: string) => {
        if (name === 'Lists') return listsCollection;
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };
    const companiesCollection = {
      doc: vi.fn().mockReturnValue(companyDoc),
    };

    adminDb = {
      collection: vi.fn().mockReturnValue(companiesCollection),
      runTransaction: vi.fn().mockImplementation(async (cb) => cb(mockTransaction)),
    };

    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('지점장 + 사유 -> 처리 성공 및 negative_override: true 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-branch-mgr',
      userData: { company_code: 'company-a', rank: '지점장', is_approved: true },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 10,
          type: 'OUT',
          allow_negative: true,
          reason_code: 'SHIPMENT',
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mockTransaction.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ quantity: -7 })
    );
    expect(mockTransaction.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        negative_override: true,
        reason_code: 'SHIPMENT',
      })
    );
  });

  it('부장 (가중치 70) -> 403 NEGATIVE_OVERRIDE_FORBIDDEN 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-dept-head',
      userData: { company_code: 'company-a', rank: '부장', is_approved: true },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 10,
          type: 'OUT',
          allow_negative: true,
          reason_code: 'SHIPMENT',
        }),
      })
    );

    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.code).toBe('NEGATIVE_OVERRIDE_FORBIDDEN');
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });

  it('사유 없음 -> 400 REASON_REQUIRED 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-branch-mgr',
      userData: { company_code: 'company-a', rank: '지점장', is_approved: true },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 10,
          type: 'OUT',
          allow_negative: true,
        }),
      })
    );

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.code).toBe('REASON_REQUIRED');
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });

  it('본문에 role: master, rank: 대표를 넣어도 userData가 부장이면 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-dept-head',
      userData: { company_code: 'company-a', rank: '부장', is_approved: true },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 10,
          type: 'OUT',
          allow_negative: true,
          reason_code: 'SHIPMENT',
          role: 'master',
          rank: '대표',
        }),
      })
    );

    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.code).toBe('NEGATIVE_OVERRIDE_FORBIDDEN');
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });
});
