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

import { GET, POST } from './route';

describe('/api/finance/vat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VAT_ENCRYPTION_SECRET = 'super-secret-vat-encryption-key-32b';
  });

  describe('GET', () => {
    it('returns 401 for unauthenticated request', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(401);
    });

    it('returns VAT summary and transactions for authenticated user', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u-fin',
        userData: { company_code: 'COMP-A', role: 'master' },
      });

      const configGet = vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ enabled: true, provider: 'POPBILL' }),
      });

      const itemsGet = vi.fn().mockResolvedValue({
        docs: [
          {
            id: 'item-1',
            data: () => ({
              type: 'SALES',
              taxType: 'TAXABLE',
              supplyAmount: 100000,
              vatAmount: 10000,
              totalAmount: 110000,
            }),
          },
        ],
      });

      mocks.getAdminDb.mockReturnValue({
        doc: vi.fn(() => ({ get: configGet })),
        collection: vi.fn(() => ({ limit: vi.fn(() => ({ get: itemsGet })) })),
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.summary.salesTaxable).toBe(100000);
      expect(json.itemsCount).toBe(1);
    });
  });

  describe('POST', () => {
    it('rejects config update without canWriteFinance permission with 403', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'admin' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.getAdminDb.mockReturnValue({});

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/vat', {
          method: 'POST',
          body: JSON.stringify({
            action: 'UPDATE_CONFIG',
            apiConfig: { enabled: true, provider: 'POPBILL', apiKey: 'key-1' },
          }),
        })
      );

      expect(res.status).toBe(403);
    });
  });
});
