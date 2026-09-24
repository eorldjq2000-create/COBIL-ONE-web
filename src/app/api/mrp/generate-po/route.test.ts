import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const batchMock = { set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
  const mockDb = {
    batch: vi.fn(() => batchMock),
    collection: vi.fn((): any => ({
      doc: vi.fn((docId: string): any => ({
        id: docId || 'mock-id',
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        collection: vi.fn((): any => ({
          doc: vi.fn((subId: string): any => ({
            id: subId || 'mock-sub-id',
            get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
          })),
          where: vi.fn((): any => ({
            get: vi.fn().mockResolvedValue({
              forEach: (cb: any) => cb({ id: 'ITEM-FRAME-01', data: () => ({ purchase_price: 3500 }) }),
            }),
          })),
        })),
      })),
    })),
  };
  return { verifyUser: vi.fn(), checkWritePermission: vi.fn(), batchMock, mockDb };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/mrp/generate-po', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
  });

  it('rejects without canWriteProduction permission with 403', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-po-1' },
        body: JSON.stringify({ materials: [{ itemId: 'M1', moqRoundedQty: 10, preferredVendorName: 'Vendor A' }] }),
      })
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canWriteProduction');
  });

  it('rejects request missing Idempotency-Key header with 400', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        body: JSON.stringify({ materials: [{ itemId: 'M1', moqRoundedQty: 10, preferredVendorName: 'Vendor A' }] }),
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Idempotency-Key');
  });

  it('handles duplicate Idempotency-Key by returning 200 and performing 0 new writes', async () => {
    (mocks.mockDb.collection as any).mockReturnValueOnce({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => ({ createdPoCount: 1, poNumbers: ['PO-20260925-1111'] }),
            }),
          })),
        })),
      })),
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'dup-key' },
        body: JSON.stringify({ materials: [{ itemId: 'M1', moqRoundedQty: 10, preferredVendorName: 'Vendor A' }] }),
      })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).message).toBe('Already processed');
    expect(mocks.batchMock.commit).toHaveBeenCalledTimes(0);
  });

  it('rejects with 400 when vendor information is missing', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-po-2' },
        body: JSON.stringify({ materials: [{ itemId: 'M1', itemName: '볼트', moqRoundedQty: 10, preferredVendorName: '' }] }),
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('거래처');
  });

  it('ignores client unitPrice 999999 and applies master item price on server', async () => {
    (mocks.mockDb.collection as any).mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((colName: string): any => {
          if (colName === 'IdempotentKeys') {
            return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
          }
          if (colName === 'Master_Items') {
            return {
              where: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  forEach: (cb: any) => cb({ id: 'ITEM-FRAME-01', data: () => ({ purchase_price: 3500 }) }),
                }),
              })),
              doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ purchase_price: 3500 }) }) })),
            };
          }
          return { doc: vi.fn(() => ({ id: 'PO-DOC-1', get: vi.fn().mockResolvedValue({ exists: false }) })) };
        }),
      })),
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-po-price-test' },
        body: JSON.stringify({
          materials: [{ itemId: 'ITEM-FRAME-01', itemName: '프레임', moqRoundedQty: 10, unitPrice: 999999, preferredVendorName: '(주)한국알루미늄' }],
        }),
      })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mocks.batchMock.commit).toHaveBeenCalledTimes(1);

    const poSetCall = mocks.batchMock.set.mock.calls.find((c: any[]) => c[1]?.po_number);
    expect(poSetCall).toBeDefined();
    expect(poSetCall![1].total_amount).toBe(35000);
    expect(poSetCall![1].items[0].unit_price).toBe(3500);
  });
});
