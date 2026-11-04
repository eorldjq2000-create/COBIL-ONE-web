import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getRiskAssessments: vi.fn(),
  getSafetyInspections: vi.fn(),
  getIncidents: vi.fn(),
  getReviews: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/services/ehs/riskService', () => ({
  getRiskAssessments: mocks.getRiskAssessments,
}));

vi.mock('@/services/ehs/inspectionService', () => ({
  getSafetyInspections: mocks.getSafetyInspections,
}));

vi.mock('@/services/ehs/incidentService', () => ({
  getIncidents: mocks.getIncidents,
}));

vi.mock('@/services/ehs/reviewService', () => ({
  getReviews: mocks.getReviews,
}));

import { GET } from './route';

describe('/api/ehs/summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calculates summary correctly', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    mocks.getRiskAssessments.mockResolvedValue([
      { id: '1', countermeasure_status: 'PENDING', reassessment_date: '2027-01-15', status: 'ASSESSED' },
      { id: '2', countermeasure_status: 'COMPLETED', reassessment_date: '2027-05-15', status: 'CLOSED' },
    ]);
    mocks.getSafetyInspections.mockResolvedValue([]);
    mocks.getIncidents.mockResolvedValue([]);
    mocks.getReviews.mockResolvedValue([]);

    const req = new NextRequest('http://localhost/api/ehs/summary');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.summary.totalRiskAssessments).toBe(2);
    expect(data.summary.pendingCountermeasures).toBe(1);
    expect(data.summary.nextReassessmentMonth).toBe('2027-01');
  });
});
