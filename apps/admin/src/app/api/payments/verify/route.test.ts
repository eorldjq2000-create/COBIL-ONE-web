import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Mock dependencies
vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
}));

const mockPaymentDocGet = vi.fn();
const mockPaymentDocSet = vi.fn();
const mockUserDocUpdate = vi.fn();
const mockBatchCommit = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'payments') {
        return {
          doc: vi.fn((docId: string) => ({
            get: mockPaymentDocGet,
          })),
        };
      }
      if (colName === 'Users') {
        return {
          doc: vi.fn((userId: string) => ({})),
        };
      }
      return { doc: vi.fn() };
    }),
    batch: vi.fn(() => ({
      set: mockPaymentDocSet,
      update: mockUserDocUpdate,
      commit: mockBatchCommit,
    })),
  },
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      JWT: vi.fn(),
    },
    androidpublisher: vi.fn(() => ({
      purchases: {
        subscriptions: {
          get: vi.fn().mockResolvedValue({
            data: {
              paymentState: 1,
            },
          }),
        },
      },
    })),
  },
}));

import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

describe('Payments Verify API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_PLAY_CLIENT_EMAIL = 'test@cobil.iam.gserviceaccount.com';
    process.env.GOOGLE_PLAY_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASC...==\n-----END PRIVATE KEY-----';
  });

  it('should return 400 when required fields are missing', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin1',
      email: 'admin@cobil.kr',
      role: 'ADMIN',
      sessionToken: 'token123',
    });

    const request = new NextRequest('http://localhost:3000/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify({
        userId: 'user1',
        // missing purchaseToken, productId, userEmail
      }),
    });

    const res = await POST(request);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('INVALID_REQUEST');
  });

  it('should return 200 early if purchaseToken was already processed (Idempotency)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin1',
      email: 'admin@cobil.kr',
      role: 'ADMIN',
      sessionToken: 'token123',
    });

    mockPaymentDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ status: 'success' }),
    });

    const request = new NextRequest('http://localhost:3000/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify({
        purchaseToken: 'existing_token_xyz',
        productId: 'plan_pro',
        userId: 'user_123',
        userEmail: 'test@example.com',
        amount: 29000,
      }),
    });

    const res = await POST(request);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain('already processed');
  });

  it('should process new purchase and execute atomic batch write', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin1',
      email: 'admin@cobil.kr',
      role: 'ADMIN',
      sessionToken: 'token123',
    });

    mockPaymentDocGet.mockResolvedValue({
      exists: false,
    });
    mockBatchCommit.mockResolvedValue(undefined);

    const request = new NextRequest('http://localhost:3000/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify({
        purchaseToken: 'new_valid_token_123',
        productId: 'plan_pro',
        userId: 'user_123',
        userEmail: 'test@example.com',
        amount: 29000,
      }),
    });

    const res = await POST(request);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockBatchCommit).toHaveBeenCalled();
  });
});
