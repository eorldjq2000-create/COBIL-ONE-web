import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockIsAuthorizedCron = vi.fn();
vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: (...args: any[]) => mockIsAuthorizedCron(...args),
}));

const mockMarkLotMismatchInTx = vi.fn();
vi.mock('@/lib/inventory/lots/lotMismatch', () => ({
  markLotMismatchInTx: (...args: any[]) => mockMarkLotMismatchInTx(...args),
}));

let mockDbData: {
  companies: any[];
  lists: any[];
  items: any[];
  lots: any[];
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: (col: string) => {
      if (col === 'Companies') {
        return {
          get: async () => ({
            docs: mockDbData.companies.map((c) => ({ id: c.id, data: () => c })),
          }),
          doc: (cc: string) => ({
            collection: (subCol: string) => {
              if (subCol === 'Lists') {
                return {
                  get: async () => ({
                    docs: mockDbData.lists.map((l) => ({ id: l.id, data: () => l })),
                  }),
                  doc: (listId: string) => ({
                    collection: (itemCol: string) => ({
                      get: async () => ({
                        docs: mockDbData.items.map((i) => ({ id: i.id, data: () => i })),
                      }),
                    }),
                  }),
                };
              }
              if (subCol === 'InventoryLots') {
                return {
                  where: () => ({
                    where: () => ({
                      get: async () => ({
                        docs: mockDbData.lots.map((lot) => ({ id: lot.id, data: () => lot })),
                      }),
                    }),
                  }),
                };
              }
              return { get: async () => ({ docs: [] }) };
            },
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  })),
}));

import { GET } from './route';

describe('lot-reconcile-scan cron route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbData = {
      companies: [{ id: 'C1', status: 'ACTIVE' }],
      lists: [{ id: 'W1' }],
      items: [],
      lots: [],
    };
  });

  it('크론 인증 없음 401', async () => {
    mockIsAuthorizedCron.mockReturnValue(false);
    const req = new NextRequest('http://localhost/api/cron/lot-reconcile-scan');
    const res = await GET(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('Unauthorized');
  });

  it('일치 품목 쓰기 0 & 응답 숫자', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    mockDbData.items = [
      { id: 'I1', lot_tracked: true, lot_assigned_qty: 15 },
    ];
    mockDbData.lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 15 },
    ];

    const req = new NextRequest('http://localhost/api/cron/lot-reconcile-scan');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.checked).toBe(1);
    expect(data.mismatched).toBe(0);
    expect(mockMarkLotMismatchInTx).toHaveBeenCalledTimes(0);
  });

  it('불일치 품목 표시 1회·이미 true 면 0 & 응답 숫자', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    mockDbData.items = [
      { id: 'I_NEW', lot_tracked: true, lot_assigned_qty: 10, lot_counter_mismatch: false },
      { id: 'I_ALREADY', lot_tracked: true, lot_assigned_qty: 10, lot_counter_mismatch: true },
    ];
    // sigma = 20 !== assigned = 10
    mockDbData.lots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 20 },
    ];

    const req = new NextRequest('http://localhost/api/cron/lot-reconcile-scan');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.checked).toBe(2);
    expect(data.mismatched).toBe(2);
    // I_NEW만 markLotMismatchInTx 호출 (1회), I_ALREADY는 이미 true라 0회
    expect(mockMarkLotMismatchInTx).toHaveBeenCalledTimes(1);
    expect(mockMarkLotMismatchInTx).toHaveBeenCalledWith(expect.anything(), 'C1', 'W1', 'I_NEW');
  });
});
