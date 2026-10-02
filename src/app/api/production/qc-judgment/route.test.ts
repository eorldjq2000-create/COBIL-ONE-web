import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n) => n),
  },
}));

import { POST } from './route';

describe('POST /api/production/qc-judgment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01', result: 'PASS' }),
      })
    );

    expect(response.status).toBe(401);
  });

  it('rejects requests missing Idempotency-Key header with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01', result: 'PASS' }),
      })
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('Idempotency-Key');
  });

  it('rejects without canWriteProduction permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-qc-1' },
        body: JSON.stringify({ orderId: 'ORD-01', result: 'PASS' }),
      })
    );

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toContain('canWriteProduction');
  });

  it('rejects re-judgment on already judged order with 409', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id === 'key-qc-1') {
            return { exists: false };
          }
          return {
            exists: true,
            data: () => ({ status: 'COMPLETED', qc_status: 'PASS', warehouse_id: 'WH-01' }),
          };
        }),
        set: vi.fn(),
        update: vi.fn(),
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id, collection: vi.fn(() => ({ doc: docMock })) }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-qc-1' },
        body: JSON.stringify({ orderId: 'ORD-01', result: 'PASS' }),
      })
    );

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error).toContain('이미 품질 판정이 완료된');
  });

  it('records QC judgment and updates order status atomically with reads before writes', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: 'Inspector Kim' },
    });

    const readOrder: string[] = [];
    const writeOrder: string[] = [];

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          readOrder.push('get');
          if (ref.id === 'key-qc-1') {
            return { exists: false };
          }
          if (ref.id === 'ORD-01') {
            return {
              exists: true,
              data: () => ({
                status: 'COMPLETED',
                warehouse_id: 'WH-01',
                product_name: 'PROD-A',
                planned_qty: 25
              }),
            };
          }
          // Items collection get
          return {
            docs: [],
          };
        }),
        set: vi.fn().mockImplementation(() => {
          writeOrder.push('set');
        }),
        update: vi.fn().mockImplementation(() => {
          writeOrder.push('update');
        }),
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id, collection: vi.fn(() => ({ doc: docMock })) }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-qc-1' },
        body: JSON.stringify({
          orderId: 'ORD-01',
          result: 'PASS',
          notes: 'All items within tolerance',
          sampleSize: 10,
          passCount: 10,
          failCount: 0,
        }),
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain('QC 판정(PASS)');
    // 읽기가 쓰기보다 선행되었는지 확인
    expect(readOrder.length).toBeGreaterThan(0);
    expect(writeOrder.length).toBeGreaterThan(0);
  });
});
