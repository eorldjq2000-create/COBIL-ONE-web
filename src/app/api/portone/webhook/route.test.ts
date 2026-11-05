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
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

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
    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'pay_123' } });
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

    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'pay_123' } });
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
    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'pay_123' } });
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
    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'pay_123' } });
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
      const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId } });
      const headers = createSignedHeaders(payload);
      const req = new NextRequest('http://localhost/api/portone/webhook', {
        method: 'POST',
        headers,
        body: payload,
      });

      mocks.fetchWithTimeout.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ status: 'PAID', currency: 'KRW', amount: { total: 50000 }, customer: { id: 'user-1' } }),
      });

      const db = createFakeDb({
        [`PendingPayments/${paymentId}`]: {
          type: 'subscription', expires_at: new Date(Date.now() + 1800000),
          status: 'PENDING', amount: 50000, company_code: 'COMP-A', uid: 'user-1', planType: 'BASIC', selectedPlan: 5, amount_source: 'server',
        },
        'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
        'Users/user-1': { company_code: 'COMP-A', role: 'master' },
      });
      mocks.getAdminDb.mockReturnValue(db);

      const res = await POST(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.message).toContain('Webhook processed successfully');
      const updates = db.writes.filter((w) => w.type === 'update');
      expect(updates.length).toBeGreaterThan(0);
      const expiryCall = updates.find((w) => w.data?.subscription_end_date);
      expect(expiryCall).toBeDefined();
      expect(expiryCall!.data.subscription_end_date.toISOString().endsWith('14:59:59.999Z')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Transaction.Cancelled: System_DLQ에 pgcancel_{paymentId}로 멱등 기록 및 자동 해지 안 함', async () => {
    const paymentId = 'pay_cancel_999';
    const payload = JSON.stringify({
      type: 'Transaction.Cancelled',
      data: { paymentId, cancellationReason: 'PG_REFUND' },
    });
    const headers = createSignedHeaders(payload);
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers,
      body: payload,
    });

    const db = createFakeDb({
      [`PendingPayments/${paymentId}`]: {
        type: 'subscription', status: 'SUCCESS', company_code: 'COMP-A',
      },
      'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dlq_id).toBe('pgcancel_pay_cancel_999');

    const dlqWrite = db.writes.find((w) => w.path === 'System_DLQ/pgcancel_pay_cancel_999');
    expect(dlqWrite).toBeDefined();
    expect(dlqWrite!.data.payment_id).toBe(paymentId);
    expect(dlqWrite!.data.source).toBe('PORTONE_WEBHOOK_TRANSACTION_CANCELLED');

    const companyUpdates = db.writes.filter((w) => w.path === 'Companies/COMP-A' && w.data?.subscriptionStatus === 'EXPIRED');
    expect(companyUpdates.length).toBe(0);
  });
});
