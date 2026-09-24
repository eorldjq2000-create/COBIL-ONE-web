import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/portone/webhook', () => {
  const rawSecret = 'mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const base64Secret = Buffer.from(rawSecret).toString('base64');
  const webhookSecret = `whsec_${base64Secret}`;
  const secretKey = Buffer.from(base64Secret, 'base64');

  function createSignedHeaders(payload: string, timestamp?: number, id = 'msg_test123') {
    const ts = timestamp ?? Math.floor(Date.now() / 1000);
    const toSign = `${id}.${ts}.${payload}`;
    const signature = crypto
      .createHmac('sha256', secretKey)
      .update(toSign)
      .digest('base64');

    return {
      'webhook-id': id,
      'webhook-timestamp': String(ts),
      'webhook-signature': `v1,${signature}`,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_WEBHOOK_SECRET = webhookSecret;
    process.env.PORTONE_API_SECRET = 'test_api_secret';
  });

  it('rejects requests with missing webhook headers with 401', async () => {
    const payload = JSON.stringify({ type: 'Payment.StatusChanged', data: { paymentId: 'pay_123' } });
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      body: payload,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Missing required webhook signature headers');
  });

  it('rejects requests when PORTONE_WEBHOOK_SECRET is not configured with 500', async () => {
    delete process.env.PORTONE_WEBHOOK_SECRET;

    const payload = JSON.stringify({ type: 'Payment.StatusChanged', data: { paymentId: 'pay_123' } });
    const headers = createSignedHeaders(payload);
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers,
      body: payload,
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
  });

  it('rejects expired webhook timestamps with 400', async () => {
    const payload = JSON.stringify({ type: 'Payment.StatusChanged', data: { paymentId: 'pay_123' } });
    const oldTimestamp = Math.floor(Date.now() / 1000) - 400; // 400 seconds ago (> 300s limit)
    const headers = createSignedHeaders(payload, oldTimestamp);
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers,
      body: payload,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('expired');
  });

  it('rejects invalid signature with 401', async () => {
    const payload = JSON.stringify({ type: 'Payment.StatusChanged', data: { paymentId: 'pay_123' } });
    const headers = createSignedHeaders(payload);
    headers['webhook-signature'] = 'v1,invalid_forged_signature_value=';

    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers,
      body: payload,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Invalid webhook signature');
  });

  it('accepts valid signatures and processes unhandled types smoothly with 200', async () => {
    const payload = JSON.stringify({ type: 'BillingKey.Issued', data: {} });
    const headers = createSignedHeaders(payload);
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers,
      body: payload,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toBe('Unhandled webhook type');
  });

  it('processes paid transaction and saves subscription with KST end of day expiry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-12T05:00:00Z'));
    try {
      const paymentId = 'pay_webhook_valid';
      const payload = JSON.stringify({ type: 'Transaction.StatusChanged', data: { paymentId } });
      const headers = createSignedHeaders(payload);
      const req = new NextRequest('http://localhost/api/portone/webhook', {
        method: 'POST',
        headers,
        body: payload,
      });

      mocks.fetchWithTimeout.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 50000 } }),
      });

      const pendingSnap = {
        exists: true,
        data: () => ({ status: 'PENDING', amount: 50000, company_code: 'COMP-A', uid: 'user-1', planType: 'BASIC', selectedPlan: 5, amount_source: 'server' }),
      };

      const updateMock = vi.fn();
      const setMock = vi.fn();
      const runTransaction = vi.fn(async (cb) => {
        return await cb({
          get: vi.fn().mockImplementation((ref) => (ref?.path?.includes?.('processedPayments') ? { exists: false } : pendingSnap)),
          update: updateMock,
          set: setMock,
        });
      });

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((coll) => ({
          doc: vi.fn((docId) => ({
            get: vi.fn().mockResolvedValue(pendingSnap),
            path: `${coll}/${docId}`,
            collection: vi.fn((sub) => ({ doc: vi.fn((subId) => ({ path: `${coll}/${docId}/${sub}/${subId}` })) })),
          })),
        })),
        runTransaction,
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.message).toContain('Webhook processed successfully');
      expect(updateMock).toHaveBeenCalled();
      const expiryCall = updateMock.mock.calls.find((call) => call[1]?.subscription_end_date);
      expect(expiryCall).toBeDefined();
      expect(expiryCall![1].subscription_end_date.toISOString().endsWith('14:59:59.999Z')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
