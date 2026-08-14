import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/portone/pay-with-credits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects an unauthenticated credit-payment request before any database write', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost/api/portone/pay-with-credits', {
        method: 'POST',
        body: JSON.stringify({ totalAmount: 1000, selectedModules: { analytics: true } }),
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });
});
