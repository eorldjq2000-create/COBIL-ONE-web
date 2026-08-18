import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/portone/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
  });

  it('rejects missing paymentId with 400', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/portone/verify', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(400);
  });

  it('rejects when payment is not PAID status', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ status: 'FAILED' }),
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/portone/verify', {
        method: 'POST',
        body: JSON.stringify({ paymentId: 'pay-123' }),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('완료되지 않았습니다');
  });

  it('detects amount tampering and aborts with 400', async () => {
    // PortOne returns 50,000 KRW
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'PAID',
        amount: { total: 50000 },
      }),
    });

    // PendingPayment expected 100,000 KRW
    const getSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ status: 'PENDING', amount: 100000 }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ get: getSnap })),
      })),
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/portone/verify', {
        method: 'POST',
        body: JSON.stringify({ paymentId: 'pay-tampered' }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('금액이 일치하지 않습니다');
  });

  it('processes verified payment and upgrades subscription successfully', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status: 'PAID',
        amount: { total: 100000 },
      }),
    });

    const getSnap = {
      exists: true,
      data: () => ({
        status: 'PENDING',
        amount: 100000,
        company_code: 'COMP-A',
        uid: 'user-1',
        planId: 'BUSINESS',
        billingCycle: 'MONTHLY',
      }),
    };

    const updateMock = vi.fn();
    const setMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockResolvedValue(getSnap),
        update: updateMock,
        set: setMock,
      };
      return await cb(transaction);
    });

    const docMock = vi.fn(() => ({
      get: vi.fn().mockResolvedValue(getSnap),
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/portone/verify', {
        method: 'POST',
        body: JSON.stringify({ paymentId: 'pay-valid' }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toContain('결제 검증 및 요금제 적용 완료');
    expect(updateMock).toHaveBeenCalled();
  });
});
