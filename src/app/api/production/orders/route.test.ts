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

import { PATCH } from './route';

describe('PATCH /api/production/orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects without canWriteProduction permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.getAdminDb.mockReturnValue({});

    const res = await PATCH(
      new NextRequest('http://localhost:3000/api/production/orders', {
        method: 'PATCH',
        body: JSON.stringify({ orderId: 'MO-01', action: 'start' }),
      })
    );

    expect(res.status).toBe(403);
  });

  it('updates production order status to IN_PROGRESS on start action', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const updateMock = vi.fn();
    const docMock = vi.fn(() => ({
      update: updateMock,
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({ doc: docMock })),
        })),
      })),
    });

    const res = await PATCH(
      new NextRequest('http://localhost:3000/api/production/orders', {
        method: 'PATCH',
        body: JSON.stringify({ orderId: 'MO-01', action: 'start' }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'IN_PROGRESS' })
    );
  });
});
