import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { createFakeDb } from './fakeDb';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST as webhookPost } from '@/app/api/portone/webhook/route';
import { POST as verifyPost } from '@/app/api/portone/verify/route';

describe('6차 수정 - 웹훅 평면 형식 및 레거시 검증 테스트 (*.fix6.test.ts)', () => {
  const rawSecret = 'mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const base64Secret = Buffer.from(rawSecret).toString('base64');
  const webhookSecret = `whsec_${base64Secret}`;
  const secretKey = Buffer.from(base64Secret, 'base64');

  function createSignedHeaders(payload: string, id = 'msg_fix6_1') {
    const ts = Math.floor(Date.now() / 1000);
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
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: 'COMP-A' }, status: 200 });
  });

  it('1-A. 웹훅 평면 형식 Paid → 포트원 단건 조회 후 개통 성공', async () => {
    const paymentId = 'pay_flat_paid_123';
    const db = createFakeDb({
      [`PendingPayments/${paymentId}`]: {
        type: 'subscription',
        status: 'PENDING',
        amount: 50000,
        amount_source: 'server',
        company_code: 'COMP-A',
        uid: 'user-1',
        selectedModules: { sales: true },
        expires_at: new Date(Date.now() + 1800000),
      },
      'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
      'Users/user-1': { company_code: 'COMP-A', role: 'master' },
      'SystemConfig/Pricing': { seatIncludedSales: 5, seatPriceSales: 3000 },
    });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'PAID',
        id: paymentId,
        amount: { total: 50000 },
        currency: 'KRW',
        customer: { id: 'user-1' },
        paidAt: new Date().toISOString(),
      }),
    });

    const payload = JSON.stringify({ payment_id: paymentId, status: 'Paid' });
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers: createSignedHeaders(payload),
      body: payload,
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toBe('Webhook processed successfully');

    const paymentDoc = await db.collection('payments').doc(paymentId).get();
    expect(paymentDoc.exists).toBe(true);
  });

  it('1-B. 웹훅 평면 형식 Ready → Unhandled 200 반환', async () => {
    const payload = JSON.stringify({ payment_id: 'pay_flat_ready_1', status: 'Ready' });
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers: createSignedHeaders(payload),
      body: payload,
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toBe('Unhandled webhook type');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('2. SUCCESS 상태이고 expires_at 없는 웹훅 → Already processed 반환 및 update 0회', async () => {
    const paymentId = 'pay_success_no_exp_1';
    const db = createFakeDb({
      [`PendingPayments/${paymentId}`]: {
        type: 'subscription',
        status: 'SUCCESS',
        amount: 50000,
        amount_source: 'server',
        company_code: 'COMP-A',
        uid: 'user-1',
      },
    });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'PAID',
        id: paymentId,
        amount: { total: 50000 },
        currency: 'KRW',
        customer: { id: 'user-1' },
      }),
    });

    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId } });
    const req = new NextRequest('http://localhost/api/portone/webhook', {
      method: 'POST',
      headers: createSignedHeaders(payload),
      body: payload,
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toBe('Already processed payment');

    const updateWrites = db.writes.filter((w) => w.type === 'update' && w.path.includes(paymentId));
    expect(updateWrites.length).toBe(0);
  });

  it('3. 레거시 PAID verify → LEGACY_PENDING_REVIEW_REQUIRED status 기록 및 400 반환', async () => {
    const paymentId = 'pay_legacy_verify_1';
    const db = createFakeDb({
      [`PendingPayments/${paymentId}`]: {
        type: 'subscription',
        status: 'PENDING',
        amount: 50000,
        amount_source: 'server',
        company_code: 'COMP-A',
        uid: 'user-1',
      },
      'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
      'Users/user-1': { company_code: 'COMP-A', role: 'master' },
    });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'PAID',
        id: paymentId,
        amount: { total: 50000 },
        currency: 'KRW',
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/portone/verify', {
      method: 'POST',
      body: JSON.stringify({ paymentId }),
    });

    const res = await verifyPost(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LEGACY_PENDING_REVIEW_REQUIRED');

    const pendingDoc = await db.collection('PendingPayments').doc(paymentId).get();
    expect(pendingDoc.data()?.status).toBe('LEGACY_PENDING_REVIEW_REQUIRED');
  });
});
