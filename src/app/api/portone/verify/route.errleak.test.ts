import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/verify', {
    method: 'POST',
    body: JSON.stringify(body),
  });

const pd = () => ({ type: 'subscription', expires_at: new Date(Date.now() + 1800000) });

const seedDbWithError = (paymentId: string, errorToThrow: Error) => {
  const db = createFakeDb({
    [`PendingPayments/${paymentId}`]: {
      ...pd(),
      status: 'PENDING',
      amount: 100000,
      company_code: 'COMP-A',
      uid: 'user-1',
      amount_source: 'server',
      planId: 'BUSINESS',
      billingCycle: 'MONTHLY',
    },
    'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
    'Users/user-1': { company_code: 'COMP-A', role: 'master' },
  });
  const runTransaction = vi.fn().mockRejectedValue(errorToThrow);
  mocks.getAdminDb.mockReturnValue({ ...db, runTransaction });
  return { db, runTransaction };
};

const mockPaid = (amount = 100000) =>
  mocks.fetchWithTimeout.mockResolvedValue({
    ok: true,
    json: vi.fn().mockResolvedValue({
      status: 'PAID',
      amount: { total: amount },
      currency: 'KRW',
    }),
  });

describe('POST /api/portone/verify - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: 'COMP-A' }, status: 200 });
  });

  it('masks internal firestore error and returns 500 without leaking sensitive error details', async () => {
    mockPaid();
    const internalErr = new Error('FIRESTORE_INTERNAL: projects/my-db-e82f3/databases/(default) deadline exceeded');
    seedDbWithError('pay-err-leak', internalErr);

    const res = await POST(makeReq({ paymentId: 'pay-err-leak' }));
    expect(res.status).toBe(500);

    const text = await res.text();
    expect(text).not.toContain('FIRESTORE_INTERNAL');
    expect(text).not.toContain('projects/');

    const data = JSON.parse(text);
    expect(data.error).toBe('결제 처리 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
  });

  it('returns 200 with already processed message when error is Already processed', async () => {
    mockPaid();
    const alreadyProcessedErr = new Error('Already processed');
    seedDbWithError('pay-already-processed', alreadyProcessedErr);

    const res = await POST(makeReq({ paymentId: 'pay-already-processed' }));
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.message).toBe('이미 처리된 결제입니다.');
  });
});
