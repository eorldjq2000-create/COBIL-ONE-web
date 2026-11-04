import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getRiskAssessments: vi.fn(),
  createRiskAssessment: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/services/ehs/riskService', () => ({
  getRiskAssessments: mocks.getRiskAssessments,
  createRiskAssessment: mocks.createRiskAssessment,
}));

import { GET, POST } from './route';

describe('/api/ehs/risks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when user is unauthenticated', async () => {
    mocks.verifyUser.mockResolvedValue({ error: '인증 실패', status: 401 });
    const req = new NextRequest('http://localhost/api/ehs/risks');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns risk assessment list for authenticated company', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    mocks.getRiskAssessments.mockResolvedValue([
      { id: 'RA-1', workplace: '프레스공정', severity: 4, probability: 3, risk_level: 12 },
    ]);

    const req = new NextRequest('http://localhost/api/ehs/risks');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.items).toHaveLength(1);
  });

  it('creates risk assessment on valid POST', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'COMP-1', role: 'admin', user_name: '홍길동' },
      status: 200,
    });
    mocks.createRiskAssessment.mockResolvedValue({
      id: 'RA-NEW',
      workplace: '용접작업',
      severity: 3,
      probability: 2,
    });

    const body = {
      workplace: '용접작업',
      risk_factor: '유해가스 흡입 위험',
      severity: 3,
      probability: 2,
      action_due_date: '2026-12-31',
      reassessment_date: '2027-01-31',
    };

    const req = new NextRequest('http://localhost/api/ehs/risks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.item.id).toBe('RA-NEW');
  });

  it('rejects invalid payload on POST with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });

    const invalidBody = {
      workplace: '', // empty workplace
    };

    const req = new NextRequest('http://localhost/api/ehs/risks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invalidBody),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
