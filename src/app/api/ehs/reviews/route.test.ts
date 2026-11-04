import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getReviews: vi.fn(),
  createReview: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/services/ehs/reviewService', () => ({
  getReviews: mocks.getReviews,
  createReview: mocks.createReview,
}));

import { GET, POST } from './route';

describe('/api/ehs/reviews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches reviews list for authorized user', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    mocks.getReviews.mockResolvedValue([
      { id: 'REV-1', target_period: '2026 하반기', status: 'DRAFT' },
    ]);

    const req = new NextRequest('http://localhost/api/ehs/reviews');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.items).toHaveLength(1);
  });

  it('creates new review item with valid payload', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    mocks.createReview.mockResolvedValue({
      id: 'REV-NEW',
      target_period: '2026 하반기',
      status: 'DRAFT',
    });

    const body = {
      target_period: '2026 하반기',
      review_date: '2026-11-04',
      summary: '하반기 안전보건 점검 결과 이상 없음',
      budget_executed_amount: 5000000,
    };

    const req = new NextRequest('http://localhost/api/ehs/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.item.id).toBe('REV-NEW');
  });
});
