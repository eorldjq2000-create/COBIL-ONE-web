import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { resolvePendingPayment } from './paymentResolver';

const PD = () => ({ type: 'subscription', uid: 'user-1', expires_at: new Date(Date.now() + 1800000) });
const paid = (total: number) => ({ status: 'PAID', currency: 'KRW', amount: { total }, customer: { id: 'user-1' } });

describe('resolvePendingPayment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('PendingPayments existing branch', () => {
    it('returns 400 errorResponse when amount_source is missing', async () => {
      const pendingSnap = {
        exists: true,
        data: () => ({ ...PD(), status: 'PENDING', amount: 50000, company_code: 'COMP-A' }),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            update: vi.fn().mockResolvedValue({}),
          })),
        })),
      });

      const res = await resolvePendingPayment('pay-no-source', paid(50000), 50000);
      expect(res.errorResponse).toEqual({ error: 'Invalid pending payment', status: 400 });
      expect(res.pendingData).toBeUndefined();
    });

    it('returns pendingData when amount_source is server and amount matches', async () => {
      const expectedData = {
        ...PD(),
        status: 'PENDING',
        amount: 50000,
        amount_source: 'server',
        company_code: 'COMP-A',
      };
      const pendingSnap = {
        exists: true,
        data: () => expectedData,
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            update: vi.fn().mockResolvedValue({}),
          })),
        })),
      });

      const res = await resolvePendingPayment('pay-server-valid', paid(50000), 50000);
      expect(res.errorResponse).toBeUndefined();
      expect(res.earlyResponse).toBeUndefined();
      expect(res.pendingData).toEqual(expectedData);
    });

    it('returns earlyResponse 200 when payment is already processed (SUCCESS)', async () => {
      const pendingSnap = {
        exists: true,
        data: () => ({ ...PD(), status: 'SUCCESS', amount: 50000, amount_source: 'server' }),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            update: vi.fn().mockResolvedValue({}),
          })),
        })),
      });

      const res = await resolvePendingPayment('pay-already-success', paid(50000), 50000);
      expect(res.earlyResponse).toEqual({ message: 'Already processed payment', status: 200 });
    });

    it('returns 400 errorResponse when amount does not match', async () => {
      const pendingSnap = {
        exists: true,
        data: () => ({ ...PD(), status: 'PENDING', amount: 50000, amount_source: 'server' }),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            update: vi.fn().mockResolvedValue({}),
          })),
        })),
      });

      const res = await resolvePendingPayment('pay-amount-mismatch', paid(70000), 70000);
      expect(res.errorResponse).toEqual({ error: 'Amount mismatch', status: 400 });
    });
  });

  describe('PendingPayments missing branch (C4a UNMATCHED_PAID_REVIEW_REQUIRED)', () => {
    it('returns earlyResponse 200 and records review when customerId is missing', async () => {
      const pendingSnap = { exists: false };
      const createMock = vi.fn().mockResolvedValue({});

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            create: createMock,
          })),
        })),
      });

      const res = await resolvePendingPayment('renew-no-customer', {}, 50000);
      expect(res.earlyResponse).toEqual({
        message: 'Pending payment not found. UNMATCHED_PAID_REVIEW_REQUIRED recorded.',
        status: 200,
      });
      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'UNMATCHED_PAID_REVIEW_REQUIRED',
          amount: 50000,
        })
      );
    });

    it('returns earlyResponse 200 when customer user exists and company_code is captured', async () => {
      const pendingSnap = { exists: false };
      const createMock = vi.fn().mockResolvedValue({});
      const userSnap = {
        exists: true,
        data: () => ({ company_code: 'COMP-RENEW' }),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((coll) => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(coll === 'PendingPayments' ? pendingSnap : userSnap),
            create: createMock,
          })),
        })),
      });

      const res = await resolvePendingPayment('renew-valid', { customer: { id: 'cust-1' }, status: 'PAID' }, 50000);
      expect(res.earlyResponse).toEqual({
        message: 'Pending payment not found. UNMATCHED_PAID_REVIEW_REQUIRED recorded.',
        status: 200,
      });
      expect(res.pendingData).toBeUndefined();
      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'UNMATCHED_PAID_REVIEW_REQUIRED',
          company_code: 'COMP-RENEW',
          uid: 'cust-1',
          amount: 50000,
        })
      );
    });

    it('returns earlyResponse 200 even if create throws (already exists)', async () => {
      const pendingSnap = { exists: false };
      const createMock = vi.fn().mockRejectedValue(new Error('Already exists'));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            create: createMock,
          })),
        })),
      });

      const res = await resolvePendingPayment('renew-exists', {}, 50000);
      expect(res.earlyResponse?.status).toBe(200);
    });
  });
});
