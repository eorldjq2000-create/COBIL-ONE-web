import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  docSet: vi.fn(),
}));

function assertNoUndefined(data: unknown): void {
  if (data === undefined) {
    throw new Error('Undefined value written to Firestore');
  }
  if (data !== null && typeof data === 'object') {
    for (const val of Object.values(data)) {
      assertNoUndefined(val);
    }
  }
}

let capturedCollectionPath: string[] = [];
const capturedDocId = 'order-req-123';

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: (name: string) => {
      capturedCollectionPath.push(name);
      return {
        doc: (company_code: string) => {
          capturedCollectionPath.push(company_code);
          return {
            collection: (subName: string) => {
              capturedCollectionPath.push(subName);
              return {
                doc: () => ({
                  id: capturedDocId,
                  set: (data: unknown) => {
                    assertNoUndefined(data);
                    mocks.docSet(data);
                    return Promise.resolve();
                  },
                }),
              };
            },
          };
        },
      };
    },
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/orders (OrderRequests Write Verification)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedCollectionPath = [];
  });

  it('successfully creates an OrderRequest with status PENDING and returns 200', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-001',
      userData: { company_code: 'COMP-TEST', user_name: '테스터' },
      status: 200,
    });

    const payload = {
      company_code: 'COMP-TEST',
      item: {
        item_id: 'ITEM-101',
        item_name: '볼트 M4',
        sku_code: 'SKU-BOLT-M4',
        unit: 'ea',
      },
      qty: 50,
      orderClient: '협력사A',
      managerName: '김과장',
    };

    const req = new NextRequest('http://localhost:3000/api/inventory/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.id).toBe(capturedDocId);
    expect(capturedCollectionPath).toEqual(['Companies', 'COMP-TEST', 'OrderRequests']);
    expect(mocks.docSet).toHaveBeenCalledTimes(1);
    expect(mocks.docSet).toHaveBeenCalledWith({
      company_code: 'COMP-TEST',
      item_id: 'ITEM-101',
      item_name: '볼트 M4',
      sku_code: 'SKU-BOLT-M4',
      quantity: 50,
      unit: 'ea',
      client_name: '협력사A',
      manager_name: '김과장',
      status: 'PENDING',
      created_at: 'SERVER_TIMESTAMP',
      created_by: 'user-001',
      branch_uid: 'HQ',
    });
  });

  it('rejects with 403 and writes 0 times when company code mismatches', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-001',
      userData: { company_code: 'COMP-OTHER', user_name: '타사유저' },
      status: 200,
    });

    const payload = {
      company_code: 'COMP-TEST',
      item: { item_id: 'ITEM-101', item_name: '볼트 M4' },
      qty: 10,
    };

    const req = new NextRequest('http://localhost:3000/api/inventory/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.success).toBe(false);
    expect(json.error).toContain('Forbidden');
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
  });

  it('rejects with 400 and writes 0 times when required fields are missing', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-001',
      userData: { company_code: 'COMP-TEST', user_name: '테스터' },
      status: 200,
    });

    const payload = {
      company_code: 'COMP-TEST',
    };

    const req = new NextRequest('http://localhost:3000/api/inventory/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
  });

  it('rejects with 401 and writes 0 times when unauthenticated', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'Invalid token',
      status: 401,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ company_code: 'COMP-TEST', qty: 10 }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
    expect(mocks.docSet).toHaveBeenCalledTimes(0);
  });
});
