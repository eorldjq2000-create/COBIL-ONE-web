import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  summarizeCardPurchases: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/finance/vat/cardSummaryService', () => ({
  summarizeCardPurchases: mocks.summarizeCardPurchases,
}));

import { POST } from './route';

describe('POST /api/finance/vat/card-summary', () => {
  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/finance/vat/card-summary', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.summarizeCardPurchases.mockResolvedValue({
      quarter: '2026Q4',
      cardSummaries: [
        {
          organization: '신한카드',
          txCount: 5,
          supply: 500000,
          vat: 50000,
          total: 550000,
          docId: 'card|2026Q4|신한카드',
        },
      ],
      totalInsertedOrUpdated: 1,
    });
  });

  it('rejects without write permission with 403', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_guest',
      userData: { company_code: 'COMP-1', role: 'staff' },
    });
    const res = await POST(createReq({ quarter: '2026Q4' }));
    expect(res.status).toBe(403);
  });

  it('rejects invalid quarter with 400', async () => {
    const res = await POST(createReq({ quarter: 'INVALID_Q' }));
    expect(res.status).toBe(400);
  });

  it('summarizes cards and returns 200', async () => {
    const res = await POST(createReq({ quarter: '2026Q4' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.cardSummaries.length).toBe(1);
    expect(json.cardSummaries[0].organization).toBe('신한카드');
  });
});
