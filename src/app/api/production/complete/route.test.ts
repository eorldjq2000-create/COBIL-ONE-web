import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  executeProductionComplete: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('./executeProductionComplete', () => ({ executeProductionComplete: mocks.executeProductionComplete }));

import { POST } from './route';

describe('POST /api/production/complete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
  });

  const makeMockDb = (orderData: any) => {
    const docOrder = vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => orderData }) }));
    return { collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: docOrder })) })) })) };
  };

  it('rejects request without Idempotency-Key header with 400', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', body: JSON.stringify({ orderId: 'ORD-01' })
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Idempotency-Key');
  });

  it('rejects cross-company access with 403', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', headers: { 'Idempotency-Key': 'k-1' }, body: JSON.stringify({ orderId: 'ORD-01', company_code: 'COMP-B' })
    }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('타사 생산 오더');
  });

  it('rejects without canWriteProduction permission with 403', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', headers: { 'Idempotency-Key': 'k-1' }, body: JSON.stringify({ orderId: 'ORD-01' })
    }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canWriteProduction');
  });

  it('rejects already completed orders with 409', async () => {
    mocks.getAdminDb.mockReturnValue(makeMockDb({ status: 'COMPLETED', warehouse_id: 'WH-01' }));
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', headers: { 'Idempotency-Key': 'k-1' }, body: JSON.stringify({ orderId: 'ORD-01' })
    }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('이미 생산이 완료된');
  });

  it('rejects with 409 when order is completed twice in transaction', async () => {
    mocks.getAdminDb.mockReturnValue(makeMockDb({ status: 'IN_PROGRESS', warehouse_id: 'WH-01' }));
    mocks.executeProductionComplete.mockRejectedValue(new Error('ALREADY_COMPLETED'));
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', headers: { 'Idempotency-Key': 'k-1' }, body: JSON.stringify({ orderId: 'ORD-01' })
    }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('이미 생산이 완료된');
  });

  it('rejects with 400 when validation error occurs in transaction', async () => {
    mocks.getAdminDb.mockReturnValue(makeMockDb({ status: 'IN_PROGRESS', warehouse_id: 'WH-01' }));
    mocks.executeProductionComplete.mockRejectedValue(new Error('VALIDATION_ERROR: 생산 수량이 누락되었습니다.'));
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', headers: { 'Idempotency-Key': 'k-1' }, body: JSON.stringify({ orderId: 'ORD-01' })
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('생산 수량');
  });

  it('executes production completion successfully when valid (200)', async () => {
    mocks.getAdminDb.mockReturnValue(makeMockDb({ status: 'IN_PROGRESS', warehouse_id: 'WH-01', item_id: 'P-1', planned_qty: 10 }));
    mocks.executeProductionComplete.mockResolvedValue(undefined);
    const res = await POST(new NextRequest('http://localhost:3000/api/production/complete', {
      method: 'POST', headers: { 'Idempotency-Key': 'k-1' }, body: JSON.stringify({ orderId: 'ORD-01' })
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mocks.executeProductionComplete).toHaveBeenCalled();
  });
});
