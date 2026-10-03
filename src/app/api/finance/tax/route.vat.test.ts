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

describe('POST /api/finance/tax VAT floor', () => {
  const batchSet = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C_A', role: 'admin' } });
    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => ({ set: batchSet, commit: vi.fn().mockResolvedValue(undefined) })),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'inv_1' })) })) })),
      })),
    });
  });

  const taxFor = async (supply: number) => {
    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({ cc: 'C_A', client: 'Client A', supply_amount: supply, type: 'SALE' }),
    });
    expect((await POST(req)).status).toBe(200);
    return batchSet.mock.calls[0][1].tax_amount;
  };

  it.each([[15, 1], [5, 0], [9, 0], [10, 1], [19, 1]])('supply %i -> tax %i', async (supply, tax) => {
    expect(await taxFor(supply)).toBe(tax);
  });
});
