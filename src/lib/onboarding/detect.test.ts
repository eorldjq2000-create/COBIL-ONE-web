import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  detectStaff,
  detectOpening,
  detectItems,
  detectWarehouse,
  runAllDetectors,
} from './detect';

const mockDb = {
  collection: vi.fn(),
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockDb,
}));

describe('onboarding detect logic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('detects staff only when unexpired pending invite or approved staff exists', async () => {
    const nowMs = 1700000000000;
    // Expired invite, no approved staff
    const mockInvitesCol = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          docs: [{ data: () => ({ status: 'PENDING', expires_at: nowMs - 1000 }) }],
        }),
      }),
    };
    const mockUsersCol = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          docs: [
            { data: () => ({ role: 'master', is_approved: true }) },
            { data: () => ({ role: 'staff', is_approved: false }) },
          ],
        }),
      }),
    };

    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue(mockInvitesCol),
          }),
        };
      }
      if (name === 'Users') return mockUsersCol;
      return {};
    });

    const res1 = await detectStaff('COMP-1', nowMs);
    expect(res1).toBe(false);

    // Unexpired invite exists
    mockInvitesCol.limit.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        docs: [{ data: () => ({ status: 'PENDING', expires_at: nowMs + 10000 }) }],
      }),
    });
    const res2 = await detectStaff('COMP-1', nowMs);
    expect(res2).toBe(true);

    // Approved staff exists
    mockInvitesCol.limit.mockReturnValue({
      get: vi.fn().mockResolvedValue({ docs: [] }),
    });
    mockUsersCol.limit.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        docs: [{ data: () => ({ role: 'staff', is_approved: true }) }],
      }),
    });
    const res3 = await detectStaff('COMP-1', nowMs);
    expect(res3).toBe(true);
  });

  it('detects opening balance only when non-reversed opening journal entry exists', async () => {
    const mockJournalsCol = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          docs: [{ data: () => ({ source: 'OPENING', reversed_by: 'REV-01' }) }],
        }),
      }),
    };

    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue(mockJournalsCol),
          }),
        };
      }
      return {};
    });

    const res1 = await detectOpening('COMP-1');
    expect(res1).toBe(false);

    mockJournalsCol.limit.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        docs: [
          { data: () => ({ source: 'OPENING', reversed_by: 'REV-01' }) },
          { data: () => ({ source: 'OPENING' }) },
        ],
      }),
    });

    const res2 = await detectOpening('COMP-1');
    expect(res2).toBe(true);
  });

  it('detects items across all active warehouses without arbitrary 20 limit', async () => {
    // 25 active warehouses, item present only in 25th warehouse
    const whDocs = Array.from({ length: 25 }, (_, i) => ({ id: `WH-${i + 1}` }));
    const mockInvListsCol = {
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: false, docs: whDocs }),
    };

    const mockListsDoc = vi.fn((whId: string) => ({
      collection: vi.fn((col: string) => {
        if (col === 'Items') {
          return {
            limit: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ empty: whId !== 'WH-25' }),
            }),
          };
        }
        return {};
      }),
    }));

    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn().mockReturnValue({
            collection: vi.fn((sub: string) => {
              if (sub === 'Inventory_Lists') return mockInvListsCol;
              if (sub === 'Lists') return { doc: mockListsDoc };
              return {};
            }),
          }),
        };
      }
      return {};
    });

    const res = await detectItems('COMP-1');
    expect(res).toBe(true);
    expect(mockListsDoc).toHaveBeenCalledTimes(25);
  });

  it('returns unknown for failed detector without crashing other detectors', async () => {
    mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn().mockReturnValue({
            collection: vi.fn((sub: string) => {
              if (sub === 'Clients') {
                return {
                  limit: vi.fn().mockReturnValue({
                    get: vi.fn().mockRejectedValue(new Error('DB_TIMEOUT')),
                  }),
                };
              }
              if (sub === 'Inventory_Lists') {
                return {
                  where: vi.fn().mockReturnThis(),
                  limit: vi.fn().mockReturnValue({
                    get: vi.fn().mockResolvedValue({ empty: false }),
                  }),
                };
              }
              return {};
            }),
          }),
        };
      }
      return {};
    });

    const results = await runAllDetectors('COMP-1', {}, ['warehouse', 'clients']);
    expect(results.warehouse).toBe(true);
    expect(results.clients).toBe('unknown');
  });
});
