import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

function createMockDb(docs: Array<{ id: string; data: () => Record<string, unknown> }>) {
  return {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        collection: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ docs }),
        })),
      })),
    })),
  };
}

describe('GET /api/sales/receivables Golden Test (P-6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const goldenDocs = [
    { id: 'doc-01-sale', data: () => ({ type: 'SALE', client_id: 'client-1', client_name: '고객사A', amount: 100000, occurred_at: '2026-09-01', branch_id: 'branch-gangnam', ref_type: 'SHIPMENT', ref_id: 'SHIP-001' }) },
    { id: 'doc-02-col', data: () => ({ type: 'COLLECTION', client_id: 'client-1', client_name: '고객사A', amount: -40000, occurred_at: '2026-09-02', branch_id: 'branch-gangnam', ref_type: 'COLLECTION', ref_id: 'COL-001' }) },
    { id: 'doc-03-ret', data: () => ({ type: 'RETURN', client_id: 'client-1', client_name: '고객사A', amount: 10000, occurred_at: '2026-09-03', branch_id: 'branch-gangnam', ref_type: 'SALES_RETURN', ref_id: 'RET-001' }) },
    { id: 'doc-04-sale-neg', data: () => ({ type: 'SALE', client_id: 'client-1', client_name: '고객사A', amount: -5000, occurred_at: '2026-09-04', branch_id: 'branch-gangnam', ref_type: 'SHIPMENT', ref_id: 'SHIP-002' }) },
    { id: 'doc-05-col-pos', data: () => ({ type: 'COLLECTION', client_id: 'client-1', client_name: '고객사A', amount: 15000, occurred_at: '2026-09-05', branch_id: 'branch-gangnam', ref_type: 'COLLECTION', ref_id: 'COL-002' }) },
    { id: 'doc-06-sale-same-date', data: () => ({ type: 'SALE', client_id: 'client-1', client_name: '고객사A', amount: 20000, occurred_at: '2026-09-05', branch_id: 'branch-gangnam', ref_type: 'SHIPMENT', ref_id: 'SHIP-003' }) },
    { id: 'doc-07-no-id', data: () => ({ type: 'SALE', client_id: null, client_name: '무명상사', amount: 30000, occurred_at: '2026-09-06', branch_id: 'branch-gangnam' }) },
    { id: 'doc-08-other', data: () => ({ type: 'SALE', client_id: null, client_name: null, client: null, amount: 7000, occurred_at: '2026-09-07', branch_id: 'branch-gangnam' }) },
    { id: 'doc-09-outside', data: () => ({ type: 'SALE', client_id: 'client-out', client_name: '지점밖고객', amount: 999999, occurred_at: '2026-09-08', branch_id: 'branch-busan' }) },
  ];

  it('목록 응답과 ?client_id= 원장 응답이 골든 스냅샷과 바이트/객체 단위로 일치한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'company-test', role: 'staff', branch: 'branch-gangnam', rank: null },
    });
    mocks.getAdminDb.mockReturnValue(createMockDb(goldenDocs));

    const listRes = await GET(new NextRequest('http://localhost:3000/api/sales/receivables'));
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody).toEqual({
      clients: [
        { client_id: 'client-1', client_name: '고객사A', totalSales: 125000, totalCollected: 55000, totalReturned: 10000, receivable: 60000, lastActivityAt: '2026-09-05' },
        { client_id: null, client_name: '무명상사', totalSales: 30000, totalCollected: 0, receivable: 30000, lastActivityAt: '2026-09-06' },
        { client_id: null, client_name: '기타', totalSales: 7000, totalCollected: 0, receivable: 7000, lastActivityAt: '2026-09-07' },
      ],
      entries: [],
      entriesByClient: {},
    });

    const ledgerRes = await GET(new NextRequest('http://localhost:3000/api/sales/receivables?client_id=client-1'));
    expect(ledgerRes.status).toBe(200);
    const ledgerBody = await ledgerRes.json();
    const expectedEntries = [
      { occurred_at: '2026-09-01', type: 'SALE', amount: 100000, ref_type: 'SHIPMENT', ref_id: 'SHIP-001', balance: 100000 },
      { occurred_at: '2026-09-02', type: 'COLLECTION', amount: -40000, ref_type: 'COLLECTION', ref_id: 'COL-001', balance: 60000 },
      { occurred_at: '2026-09-03', type: 'RETURN', amount: -10000, ref_type: 'SALES_RETURN', ref_id: 'RET-001', balance: 50000 },
      { occurred_at: '2026-09-04', type: 'SALE', amount: 5000, ref_type: 'SHIPMENT', ref_id: 'SHIP-002', balance: 55000 },
      { occurred_at: '2026-09-05', type: 'COLLECTION', amount: -15000, ref_type: 'COLLECTION', ref_id: 'COL-002', balance: 40000 },
      { occurred_at: '2026-09-05', type: 'SALE', amount: 20000, ref_type: 'SHIPMENT', ref_id: 'SHIP-003', balance: 60000 },
    ];

    expect(ledgerBody).toEqual({
      clients: listBody.clients,
      entries: expectedEntries,
      entriesByClient: { 'client-1': expectedEntries },
    });
  });
});
