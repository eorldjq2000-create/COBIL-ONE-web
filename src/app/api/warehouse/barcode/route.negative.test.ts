import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

type DbWrite = { type: 'update' | 'set'; data: Record<string, unknown> };
let mockDbState: {
  itemData: Record<string, unknown> | null;
  writes: DbWrite[];
};

describe('POST /api/warehouse/barcode negative override', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = {
      itemData: { quantity: 3, safety_stock: 5, item_name: '바코드품목' },
      writes: [],
    };

    const mockAdminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn((docKey?: string) => ({
          id: docKey || 'comp-doc-id',
          collection: vi.fn(() => ({
            doc: vi.fn((subKey?: string) => ({
              id: subKey || 'sub-doc-id',
              collection: vi.fn(() => ({
                doc: vi.fn((itId?: string) => ({
                  id: itId || 'item-id',
                  collection: vi.fn(() => ({
                    limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
                    doc: vi.fn((id?: string) => ({ id: id || 'sub-doc' })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn().mockImplementation(async (ref: any) => {
            if (ref?.empty !== undefined || ref?._isQuery) {
              return { empty: true, size: 0, docs: [] };
            }
            return {
              exists: Boolean(mockDbState.itemData),
              data: () => mockDbState.itemData,
            };
          }),
          update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            mockDbState.writes.push({ type: 'update', data });
          }),
          set: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            mockDbState.writes.push({ type: 'set', data });
          }),
        };
        return await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const baseBody = {
    listId: 'LIST-1',
    scannedItem: { id: 'item-1', item_name: '바코드품목' },
    actionType: 'subtract',
    qty: 10,
    allow_negative: true,
    reason_code: 'SHIPMENT',
  };

  it('지점장 + 사유 -> 처리 성공 및 negative_override: true 기록', async () => {
    const { POST } = await import('./route');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-branch-mgr',
      userData: { company_code: 'COMP-A', rank: '지점장', is_approved: true },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/barcode', {
        method: 'POST',
        body: JSON.stringify(baseBody),
      })
    );

    expect(res.status).toBe(200);
    const updateWrite = mockDbState.writes.find((w) => w.type === 'update');
    expect(updateWrite?.data.quantity).toBe(-7);
    const setWrite = mockDbState.writes.find((w) => w.type === 'set');
    expect(setWrite?.data.negative_override).toBe(true);
    expect(setWrite?.data.reason_code).toBe('SHIPMENT');
  });

  it('부장 (가중치 70) -> 403 NEGATIVE_OVERRIDE_FORBIDDEN 및 쓰기 0', async () => {
    const { POST } = await import('./route');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-dept-head',
      userData: { company_code: 'COMP-A', rank: '부장', is_approved: true },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/barcode', {
        method: 'POST',
        body: JSON.stringify(baseBody),
      })
    );

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('NEGATIVE_OVERRIDE_FORBIDDEN');
    expect(mockDbState.writes.length).toBe(0);
  });

  it('사유 없음 -> 400 REASON_REQUIRED 및 쓰기 0', async () => {
    const { POST } = await import('./route');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-branch-mgr',
      userData: { company_code: 'COMP-A', rank: '지점장', is_approved: true },
    });

    const { reason_code: _removed, ...noReasonBody } = baseBody;
    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/barcode', {
        method: 'POST',
        body: JSON.stringify(noReasonBody),
      })
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('REASON_REQUIRED');
    expect(mockDbState.writes.length).toBe(0);
  });

  it('본문에 role: master, rank: 대표를 넣어도 userData가 부장이면 403', async () => {
    const { POST } = await import('./route');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-dept-head',
      userData: { company_code: 'COMP-A', rank: '부장', is_approved: true },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/barcode', {
        method: 'POST',
        body: JSON.stringify({
          ...baseBody,
          role: 'master',
          rank: '대표',
        }),
      })
    );

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('NEGATIVE_OVERRIDE_FORBIDDEN');
    expect(mockDbState.writes.length).toBe(0);
  });
});
