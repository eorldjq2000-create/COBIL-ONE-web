import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
  processAiTokenPurchase: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));
vi.mock('./paymentProcessor', async () => {
  const actual: any = await vi.importActual('./paymentProcessor');
  return {
    ...actual,
    processAiTokenPurchase: mocks.processAiTokenPurchase,
  };
});
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

describe('POST /api/portone/webhook AI Token Purchase (3차 8번)', () => {
  const rawSecret = 'mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const base64Secret = Buffer.from(rawSecret).toString('base64');
  const webhookSecret = `whsec_${base64Secret}`;
  const secretKey = Buffer.from(base64Secret, 'base64');

  function createSignedHeaders(payload: string, timestamp?: number, id = 'msg_test123') {
    const ts = timestamp ?? Math.floor(Date.now() / 1000);
    const toSign = `${id}.${ts}.${payload}`;
    const signature = crypto.createHmac('sha256', secretKey).update(toSign).digest('base64');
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

  it('AI 토큰 웹훅 수신 시 route를 거쳐 processAiTokenPurchase가 호출되고 200 반환 (단위 테스트)', async () => {
    const paymentId = 'pay_ai_tok_999';
    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId } });
    const headers = createSignedHeaders(payload);
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers,
      body: payload,
    });

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'PAID',
        currency: 'KRW',
        amount: { total: 20000 },
        customer: { id: 'user-token-buyer' },
      }),
    });

    const pendingData = {
      type: 'ai_token_purchase',
      amount: 20000,
      amount_source: 'server',
      tokenAmount: 2000,
      company_code: 'COMP_AI_TEST',
      status: 'PENDING',
      uid: 'user-token-buyer',
      expires_at: new Date(Date.now() + 1800000),
    };

    const db = createFakeDb({
      [`PendingPayments/${paymentId}`]: pendingData,
      'Companies/COMP_AI_TEST': { subscriptionStatus: 'ACTIVE' },
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await POST(req);
    expect(res.status).toBe(200);
    const resJson = await res.json();
    expect(resJson.message).toBe('AI token purchase processed successfully');
    expect(mocks.processAiTokenPurchase).toHaveBeenCalledTimes(1);
    expect(mocks.processAiTokenPurchase).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'ai_token_purchase', amount: 20000 }),
      paymentId
    );
  });
});
