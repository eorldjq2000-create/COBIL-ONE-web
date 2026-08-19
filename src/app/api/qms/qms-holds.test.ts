import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST as handleLotHoldAction } from './lots/holds/route';

describe('QMS LOT Hold & Release API Suite', () => {
  let fakeFirestore: any;
  let mockLotDoc: any;
  let mockHoldDoc: any;
  let mockHoldsCollection: any;
  let mockTx: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockHoldDoc = {
      id: 'hold-123',
    };

    mockHoldsCollection = {
      doc: vi.fn().mockReturnValue(mockHoldDoc),
    };

    mockLotDoc = {
      id: 'LOT-999',
      collection: vi.fn().mockReturnValue(mockHoldsCollection),
    };

    mockTx = {
      get: vi.fn(),
      set: vi.fn(),
      update: vi.fn(),
    };

    fakeFirestore = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue(mockLotDoc),
          }),
        }),
      }),
      runTransaction: vi.fn(async (callback) => callback(mockTx)),
    };

    mocks.getAdminDb.mockReturnValue(fakeFirestore);
  });

  it('rejects request when qms module is not entitled', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-1', role: 'STAFF' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'QMS module inactive' });

    const res = await handleLotHoldAction(
      new NextRequest('http://localhost:3000/api/qms/lots/holds', {
        method: 'POST',
        body: JSON.stringify({ lot_id: 'LOT-1' }),
      })
    );

    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('QMS module inactive');
  });

  it('successfully applies a quality HOLD on a lot within transaction', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-1', role: 'QA_MANAGER', uid: 'qa-1', user_name: 'QA Inspector' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    // Mock existing LOT with 100 qty, 0 held
    mockTx.get.mockImplementation(async (ref: any) => {
      return {
        exists: true,
        data: () => ({
          quantity: 100,
          hold_qty: 0,
          quality_status: 'PASS',
        }),
      };
    });

    const res = await handleLotHoldAction(
      new NextRequest('http://localhost:3000/api/qms/lots/holds', {
        method: 'POST',
        body: JSON.stringify({
          action: 'HOLD',
          lot_id: 'LOT-999',
          hold_qty: 30,
          reason: 'Visual surface scratch detected',
          ncr_id: 'NCR-2608-0001',
        }),
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.result.action).toBe('HOLD');
    expect(data.result.new_hold_qty).toBe(30);
    expect(data.result.quality_status).toBe('HELD');
  });

  it('rejects HOLD when hold quantity exceeds available lot quantity', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-1', role: 'QA_MANAGER', uid: 'qa-1', user_name: 'QA Inspector' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    // Mock existing LOT with 50 qty
    mockTx.get.mockImplementation(async (ref: any) => {
      return {
        exists: true,
        data: () => ({
          quantity: 50,
          hold_qty: 0,
        }),
      };
    });

    const res = await handleLotHoldAction(
      new NextRequest('http://localhost:3000/api/qms/lots/holds', {
        method: 'POST',
        body: JSON.stringify({
          action: 'HOLD',
          lot_id: 'LOT-999',
          hold_qty: 60, // Exceeds 50
        }),
      })
    );

    expect(res.status).toBe(400); // Validation error handled with 400
    const data = await res.json();
    expect(data.error).toContain('초과할 수 없습니다');
  });
});
