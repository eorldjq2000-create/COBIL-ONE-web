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

describe('POST /api/production/mps - CONFIRM_MPS metadata & forgery defense (route.confirm2.test.ts)', () => {
  const setMock = vi.fn();
  const commitMock = vi.fn().mockResolvedValue(undefined);
  const batchMock = { set: setMock, commit: commitMock };
  const docMock = vi.fn((id: string) => ({ id }));
  const collectionMock = vi.fn(() => ({ doc: docMock }));
  const companyDocMock = vi.fn(() => ({ collection: collectionMock }));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-emp-99',
      userData: { company_code: 'COMP-TEST' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => batchMock),
      collection: vi.fn(() => ({ doc: companyDocMock })),
    });
  });

  it('확정 시 status CONFIRMED 및 confirmed_by 저장, merge: true 적용', async () => {
    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          company_code: 'COMP-TEST',
          action: 'CONFIRM_MPS',
          planData: {
            scheduledPlans: [
              { plan_id: 'MPS-TEST-01', item_code: 'PROD-X', scheduled_qty: 100 },
            ],
          },
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(1);

    const savedDoc = setMock.mock.calls[0][1];
    const options = setMock.mock.calls[0][2];

    expect(savedDoc.status).toBe('CONFIRMED');
    expect(savedDoc.confirmed_by).toBe('user-emp-99');
    expect(typeof savedDoc.confirmed_at).toBe('string');
    expect(options).toEqual({ merge: true });
  });

  it('클라이언트가 보낸 production_order_id, mrp_run_id, status:ORDER_DRAFTED 는 제거되어 저장', async () => {
    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          company_code: 'COMP-TEST',
          action: 'CONFIRM_MPS',
          planData: {
            scheduledPlans: [
              {
                plan_id: 'MPS-FORGE-01',
                item_code: 'PROD-Y',
                scheduled_qty: 50,
                status: 'ORDER_DRAFTED',
                production_order_id: 'FORGED-ORDER-ID',
                mrp_run_id: 'FORGED-MRP-RUN-ID',
                confirmed_by: 'hacker-uid',
                confirmed_at: '2020-01-01T00:00:00.000Z',
              },
            ],
          },
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(1);

    const savedDoc = setMock.mock.calls[0][1];
    expect(savedDoc.status).toBe('CONFIRMED');
    expect(savedDoc.confirmed_by).toBe('user-emp-99');
    expect(savedDoc.production_order_id).toBeUndefined();
    expect(savedDoc.mrp_run_id).toBeUndefined();
    expect(savedDoc.confirmed_at).not.toBe('2020-01-01T00:00:00.000Z');
  });
});
