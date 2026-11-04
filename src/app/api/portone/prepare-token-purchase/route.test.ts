import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/portone/prepare-token-purchase', () => {
  let mockSet: any;
  let mockPricingGet: any;
  let mockPendingGet: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockSet = vi.fn().mockResolvedValue(undefined);

    // Default auth mock: authenticated user
    mocks.verifyUser.mockResolvedValue({
      uid: 'user123',
      userData: { company_code: 'COMP_A' },
    });

    // Default pricing document: pricePerToken = 1.5, discountToken5k = 30%
    // 10,000 tokens * 1.5 * 0.7 = 10,500
    mockPricingGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        pricePerToken: 1.5,
        discountToken1k: 10,
        discountToken3k: 20,
        discountToken5k: 30,
      }),
    });

    // Default pending payment doc: does not exist
    mockPendingGet = vi.fn().mockResolvedValue({
      exists: false,
      data: () => null,
    });

    // Setup AdminDb collection structure
    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'SystemConfig') {
          return {
            doc: (docName: string) => {
              if (docName === 'Pricing') {
                return { get: mockPricingGet };
              }
              return { get: vi.fn().mockResolvedValue({ exists: false }) };
            },
          };
        }
        if (colName === 'PendingPayments') {
          return {
            doc: (docId: string) => ({
              get: mockPendingGet,
              set: mockSet,
            }),
          };
        }
        return {};
      },
    });
  });

  it('1. ignores tampered client amount and stores server-calculated amount', async () => {
    const request = new NextRequest('http://localhost/api/portone/prepare-token-purchase', {
      method: 'POST',
      body: JSON.stringify({ paymentId: 'p1', tokenAmount: 10000, amount: 100 }),
    });

    const response = await POST(request);
    const resJson = await response.json();

    expect(response.status).toBe(200);
    expect(resJson.success).toBe(true);
    expect(mockSet).toHaveBeenCalledTimes(1);

    const savedData = mockSet.mock.calls[0][0];
    expect(savedData.amount).toBe(10500);
    expect(savedData.amount).not.toBe(100);
    expect(savedData.amount_source).toBe('server');
    expect(savedData.unit_price).toBe(1.5);
  });

  it('2. accepts request without client amount parameter and calculates correctly', async () => {
    const request = new NextRequest('http://localhost/api/portone/prepare-token-purchase', {
      method: 'POST',
      body: JSON.stringify({ paymentId: 'p2', tokenAmount: 10000 }),
    });

    const response = await POST(request);
    const resJson = await response.json();

    expect(response.status).toBe(200);
    expect(resJson.success).toBe(true);
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(mockSet.mock.calls[0][0].amount).toBe(10500);
  });

  it('3. rejects invalid token amounts (0, negative, string, float) with 400', async () => {
    const invalidAmounts = [0, -5, 'abc', 1.5];

    for (const tokenAmount of invalidAmounts) {
      vi.clearAllMocks();
      const request = new NextRequest('http://localhost/api/portone/prepare-token-purchase', {
        method: 'POST',
        body: JSON.stringify({ paymentId: 'p3', tokenAmount }),
      });

      const response = await POST(request);
      expect(response.status).toBe(400);
      expect(mockSet).not.toHaveBeenCalled();
    }
  });
});
