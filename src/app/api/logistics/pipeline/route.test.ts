import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const update = vi.fn();
  const runTransaction = vi.fn();
  const doc = vi.fn(() => ({ update }));
  const collection = vi.fn(() => ({ doc }));
  const getAdminDb = vi.fn(() => ({
    collection,
    runTransaction,
  }));
  return {
    verifyUser: vi.fn(),
    update,
    runTransaction,
    doc,
    collection,
    getAdminDb,
  };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './route';

describe('POST /api/logistics/pipeline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost:3000/api/logistics/pipeline', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'ship', orderId: 'ord-123' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('Unauthorized');
  });

  it('rejects invalid CSRF origin with 403', async () => {
    const req = new NextRequest('http://localhost:3000/api/logistics/pipeline', {
      method: 'POST',
      headers: {
        origin: 'http://malicious-attacker.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'ship' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('CSRF');
  });

  it('returns 409 and redirect for action=ship without any Firestore update/runTransaction', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP_01' },
    });

    const req = new NextRequest('http://localhost:3000/api/logistics/pipeline', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'ship', orderId: 'ord-123' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data).toEqual({
      error: 'USE_CANONICAL_FLOW',
      redirect: '/orders/shipments',
    });

    // Firestore DB 쓰기 0회 검증
    expect(mocks.update).toHaveBeenCalledTimes(0);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
    expect(mocks.getAdminDb).toHaveBeenCalledTimes(0);
  });

  it('returns 409 and redirect for action=receipt without any Firestore update/runTransaction', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP_01' },
    });

    const req = new NextRequest('http://localhost:3000/api/logistics/pipeline', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'receipt',
        poId: 'po-123',
        productId: 'prod-456',
        passedQty: 10,
        failedQty: 0,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data).toEqual({
      error: 'USE_CANONICAL_FLOW',
      redirect: '/orders/inbound/inspect',
    });

    // Firestore DB 쓰기 0회 검증
    expect(mocks.update).toHaveBeenCalledTimes(0);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
    expect(mocks.getAdminDb).toHaveBeenCalledTimes(0);
  });

  it('returns 400 for invalid action', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP_01' },
    });

    const req = new NextRequest('http://localhost:3000/api/logistics/pipeline', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'unknown_action' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Invalid action');
  });
});
