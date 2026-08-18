import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  executeProductionComplete: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('./executeProductionComplete', () => ({
  executeProductionComplete: mocks.executeProductionComplete,
}));

import { POST } from './route';

describe('POST /api/production/complete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects request without Idempotency-Key header', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01' }),
      })
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('Idempotency-Key');
  });

  it('rejects cross-company access (tenant isolation)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-123' },
        body: JSON.stringify({ orderId: 'ORD-01', company_code: 'COMP-B' }),
      })
    );

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toContain('타사 생산 오더');
  });

  it('rejects already completed orders', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const getSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ status: 'COMPLETED', warehouse_id: 'WH-01' }),
    });

    const docOrder = vi.fn(() => ({ get: getSnap }));
    const colOrder = vi.fn(() => ({ doc: docOrder }));
    const docCompany = vi.fn(() => ({ collection: colOrder }));
    const colCompany = vi.fn(() => ({ doc: docCompany }));

    mocks.getAdminDb.mockReturnValue({
      collection: colCompany,
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-123' },
        body: JSON.stringify({ orderId: 'ORD-01' }),
      })
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('이미 생산이 완료된');
  });

  it('executes production completion successfully when valid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const getSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ status: 'IN_PROGRESS', warehouse_id: 'WH-01', item_id: 'PROD-01', order_qty: 10 }),
    });

    const docOrder = vi.fn(() => ({ get: getSnap }));
    const colOrder = vi.fn(() => ({ doc: docOrder }));
    const docCompany = vi.fn(() => ({ collection: colOrder }));
    const colCompany = vi.fn(() => ({ doc: docCompany }));

    mocks.getAdminDb.mockReturnValue({
      collection: colCompany,
    });

    mocks.executeProductionComplete.mockResolvedValue(undefined);

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-123' },
        body: JSON.stringify({ orderId: 'ORD-01' }),
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(mocks.executeProductionComplete).toHaveBeenCalled();
  });
});
