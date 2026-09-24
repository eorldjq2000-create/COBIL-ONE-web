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

describe('POST /api/production/mps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => ({ set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) })),
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn() })) })) })),
    });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({ action: 'CONFIRM_MPS' }),
      })
    );

    expect(response.status).toBe(401);
  });

  it('rejects requests without canWriteProduction permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CONFIRM_MPS',
          planData: {
            scheduledPlans: [{ plan_id: 'PLAN-01' }],
          },
        }),
      })
    );

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toContain('canWriteProduction');
  });

  it('rejects malformed or empty plans with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    // Empty array
    const emptyRes = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CONFIRM_MPS',
          planData: { scheduledPlans: [] },
        }),
      })
    );
    expect(emptyRes.status).toBe(400);

    // Missing plan_id
    const invalidRes = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CONFIRM_MPS',
          planData: { scheduledPlans: [{ invalid: 'no-id' }] },
        }),
      })
    );
    expect(invalidRes.status).toBe(400);
  });

  it('successfully confirms MPS plans when using client planData payload (200)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const setMock = vi.fn();
    const commitMock = vi.fn().mockResolvedValue(undefined);
    const batchMock = {
      set: setMock,
      commit: commitMock,
    };

    const docMock = vi.fn((id: string) => ({ id }));
    const collectionMock = vi.fn(() => ({ doc: docMock }));
    const companyDocMock = vi.fn(() => ({ collection: collectionMock }));

    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => batchMock),
      collection: vi.fn(() => ({ doc: companyDocMock })),
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          company_code: 'COMP-A',
          action: 'CONFIRM_MPS',
          planData: {
            scheduledPlans: [
              { plan_id: 'MPS-01', item_code: 'PROD-A', required_hours: 5 },
              { plan_id: 'MPS-02', item_code: 'PROD-B', required_hours: 8 },
            ],
            confirmedAt: '2026-09-25T00:00:00Z',
          },
        }),
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain('2건 확정 완료');
    expect(setMock).toHaveBeenCalledTimes(2);
    expect(commitMock).toHaveBeenCalledTimes(1);
  });
});
