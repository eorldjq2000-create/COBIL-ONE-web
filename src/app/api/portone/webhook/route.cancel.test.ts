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

describe('POST /api/portone/webhook - Transaction.Cancelled DLQ 규격', () => {
  const rawSecret = 'mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const base64Secret = Buffer.from(rawSecret).toString('base64');
  const webhookSecret = `whsec_${base64Secret}`;
  const secretKey = Buffer.from(base64Secret, 'base64');

  function createSignedHeaders(payload: string, timestamp?: number, id = 'msg_cancel_test') {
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

  it('Transaction.Cancelled 수신 시 resolved: false, created_at, error_reason 필드가 DLQ에 기록된다', async () => {
    const paymentId = 'pay_cancel_dlq_1';
    const payload = JSON.stringify({
      type: 'Transaction.Cancelled',
      data: { paymentId, cancellationReason: 'CUSTOMER_REQUEST' },
    });
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers: createSignedHeaders(payload),
      body: payload,
    });

    const db = createFakeDb({});
    mocks.getAdminDb.mockReturnValue(db);

    const res = await POST(req);
    expect(res.status).toBe(200);

    const dlqWrite = db.writes.find((w) => w.path === `System_DLQ/pgcancel_${paymentId}`);
    expect(dlqWrite).toBeDefined();
    expect(dlqWrite!.type).toBe('create'); // set merge 가 아닌 create() 로 기록
    expect(dlqWrite!.data.resolved).toBe(false);
    expect(dlqWrite!.data.created_at).toBeDefined();
    expect(dlqWrite!.data.error_reason).toBe('CUSTOMER_REQUEST');
  });

  it('이미 존재하는 pgcancel 문서에 재전달되면 덮어쓰지 않고 200 반환한다', async () => {
    const paymentId = 'pay_cancel_dlq_existing';
    const payload = JSON.stringify({
      type: 'Transaction.Cancelled',
      data: { paymentId, cancellationReason: 'RETRY_REASON' },
    });
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers: createSignedHeaders(payload),
      body: payload,
    });

    const existingData = {
      resolved: false,
      created_at: 1000,
      original_collection: 'payments',
      payment_id: paymentId,
      error_reason: 'FIRST_REASON',
    };
    const db = createFakeDb({
      [`System_DLQ/pgcancel_${paymentId}`]: existingData,
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await POST(req);
    expect(res.status).toBe(200);

    // 기존 데이터가 덮어써지지 않고 그대로 유지됨
    const docSnap = await db.collection('System_DLQ').doc(`pgcancel_${paymentId}`).get();
    expect(docSnap.data().error_reason).toBe('FIRST_REASON');
  });
});
