import { describe, it, expect, vi } from 'vitest';
import { checkInboundCapacity, capacityResponse } from './capacityGuard';

function createMockAdminDb(opts: {
  whExists?: boolean;
  capacity_pallets?: number | null;
  items?: Array<{ id: string; data: Record<string, any> }>;
  policy?: 'WARN' | 'BLOCK';
  throwOnGet?: boolean;
}) {
  return {
    collection: vi.fn((collName: string) => {
      if (collName === 'Companies') {
        return {
          doc: vi.fn((cc: string) => ({
            collection: vi.fn((subColl: string) => {
              if (subColl === 'Inventory_Lists') {
                return {
                  doc: vi.fn((whId: string) => ({
                    get: vi.fn(async () => {
                      if (opts.throwOnGet) throw new Error('Firestore error');
                      return {
                        exists: opts.whExists !== false,
                        data: () => ({
                          capacity_pallets: opts.capacity_pallets,
                        }),
                      };
                    }),
                  })),
                };
              }
              if (subColl === 'config') {
                return {
                  doc: vi.fn((docId: string) => ({
                    get: vi.fn(async () => ({
                      exists: Boolean(opts.policy),
                      data: () => ({ capacity_policy: opts.policy }),
                    })),
                  })),
                };
              }
              if (subColl === 'Lists') {
                return {
                  doc: vi.fn((whId: string) => ({
                    collection: vi.fn((itemsName: string) => ({
                      get: vi.fn(async () => ({
                        empty: !opts.items || opts.items.length === 0,
                        docs: (opts.items || []).map((item) => ({
                          id: item.id,
                          data: () => item.data,
                        })),
                      })),
                    })),
                  })),
                };
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  };
}

describe('capacityGuard', () => {
  it('returns null when capacity is missing or not set', async () => {
    const db = createMockAdminDb({
      whExists: true,
      capacity_pallets: null,
    });
    const result = await checkInboundCapacity(db, 'TEST_CC', 'wh_1', [
      { itemId: 'item_1', qty: 10 },
    ]);
    expect(result).toBeNull();
    expect(capacityResponse(result)).toBeNull();
  });

  it('returns null when warehouse doc does not exist', async () => {
    const db = createMockAdminDb({ whExists: false });
    const result = await checkInboundCapacity(db, 'TEST_CC', 'wh_1', [
      { itemId: 'item_1', qty: 10 },
    ]);
    expect(result).toBeNull();
    expect(capacityResponse(result)).toBeNull();
  });

  it('handles over capacity with WARN policy: over is true, response is null', async () => {
    const db = createMockAdminDb({
      whExists: true,
      capacity_pallets: 10,
      policy: 'WARN',
      items: [
        { id: 'item_1', data: { quantity: 450, units_per_pallet: 50 } }, // 9 pallets used
      ],
    });
    // incoming 100 units of item_1 -> 2 pallets. total = 9 + 2 = 11 > 10 (exceeded)
    const result = await checkInboundCapacity(db, 'TEST_CC', 'wh_1', [
      { itemId: 'item_1', qty: 100 },
    ]);

    expect(result).not.toBeNull();
    expect(result?.over).toBe(true);
    expect(result?.policy).toBe('WARN');
    expect(result?.capacity).toBe(10);
    expect(result?.used).toBe(9);
    expect(result?.incomingPallets).toBe(2);

    const res = capacityResponse(result);
    expect(res).toBeNull();
  });

  it('handles over capacity with BLOCK policy: over is true, response is 409', async () => {
    const db = createMockAdminDb({
      whExists: true,
      capacity_pallets: 10,
      policy: 'BLOCK',
      items: [
        { id: 'item_1', data: { quantity: 450, units_per_pallet: 50 } }, // 9 pallets used
      ],
    });
    const result = await checkInboundCapacity(db, 'TEST_CC', 'wh_1', [
      { itemId: 'item_1', qty: 100 },
    ]);

    expect(result?.over).toBe(true);
    expect(result?.policy).toBe('BLOCK');

    const res = capacityResponse(result);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(409);
    const body = await res?.json();
    expect(body).toEqual({
      error: '창고 용량(파렛트)을 넘습니다.',
      code: 'CAPACITY_EXCEEDED',
      capacity: 10,
      used: 9,
      incomingPallets: 2,
    });
  });

  it('returns null when DB read throws exception', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = createMockAdminDb({ throwOnGet: true });

    const result = await checkInboundCapacity(db, 'TEST_CC', 'wh_1', [
      { itemId: 'item_1', qty: 10 },
    ]);

    expect(result).toBeNull();
    expect(capacityResponse(result)).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
