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

import { POST } from './route';

interface MockDoc {
  id: string;
  path: string;
  collection: (colName: string) => {
    path: string;
    doc: (docId?: string) => MockDoc;
  };
}

function createMockDoc(parentPath: string, id: string): MockDoc {
  const docPath = `${parentPath}/${id}`;
  return {
    id,
    path: docPath,
    collection: (colName: string) => ({
      path: `${docPath}/${colName}`,
      doc: (docId?: string) => createMockDoc(`${docPath}/${colName}`, docId || 'auto-id'),
    }),
  };
}

describe('POST /api/production/qc-judgment (no double stock)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'inspector-1',
      userData: { company_code: 'COMP-A', user_name: 'QC Leader' },
    });
  });

  it('rejects with 409 ORDER_NOT_COMPLETED when order status is not COMPLETED', async () => {
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: { id: string }) => {
          if (ref.id === 'key-qc-uncompleted') return { exists: false };
          return {
            exists: true,
            data: () => ({ status: 'IN_PROGRESS', warehouse_id: 'WH-01', planned_qty: 10 }),
          };
        }),
        set: vi.fn(),
        update: vi.fn(),
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => ({
        path: colName,
        doc: (id: string) => createMockDoc(colName, id),
      }),
      runTransaction,
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-qc-uncompleted' },
        body: JSON.stringify({ orderId: 'ORD-UNFINISHED', result: 'PASS' }),
      })
    );

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error).toContain('ORDER_NOT_COMPLETED');
  });

  it('performs 0 writes to Items collection on PASS judgment', async () => {
    const writtenPaths: string[] = [];

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: { id: string }) => {
          if (ref.id === 'key-qc-pass') return { exists: false };
          return {
            exists: true,
            data: () => ({
              status: 'COMPLETED',
              warehouse_id: 'WH-01',
              product_name: 'Finished Widget',
              planned_qty: 50,
            }),
          };
        }),
        set: vi.fn().mockImplementation((ref: { path: string }) => {
          writtenPaths.push(ref.path);
        }),
        update: vi.fn().mockImplementation((ref: { path: string }) => {
          writtenPaths.push(ref.path);
        }),
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => ({
        path: colName,
        doc: (id: string) => createMockDoc(colName, id),
      }),
      runTransaction,
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-qc-pass' },
        body: JSON.stringify({
          orderId: 'ORD-DONE',
          result: 'PASS',
          notes: 'Passed all checks',
        }),
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);

    const itemWrites = writtenPaths.filter(path => path.includes('/Items/'));
    expect(itemWrites.length).toBe(0);
  });

  it('records Transfer_Logs and 0 Items writes on FAIL judgment', async () => {
    const writtenPaths: string[] = [];

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: { id: string }) => {
          if (ref.id === 'key-qc-fail') return { exists: false };
          return {
            exists: true,
            data: () => ({
              status: 'COMPLETED',
              warehouse_id: 'WH-01',
              product_name: 'Defective Widget',
              planned_qty: 30,
            }),
          };
        }),
        set: vi.fn().mockImplementation((ref: { path: string }) => {
          writtenPaths.push(ref.path);
        }),
        update: vi.fn().mockImplementation((ref: { path: string }) => {
          writtenPaths.push(ref.path);
        }),
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => ({
        path: colName,
        doc: (id: string) => createMockDoc(colName, id),
      }),
      runTransaction,
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/production/qc-judgment', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-qc-fail' },
        body: JSON.stringify({
          orderId: 'ORD-DONE-2',
          result: 'FAIL',
          notes: 'Defective parts discovered',
        }),
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);

    expect(writtenPaths.some(p => p.includes('Transfer_Logs'))).toBe(true);
    expect(writtenPaths.some(p => p.includes('/Items/'))).toBe(false);
  });
});
