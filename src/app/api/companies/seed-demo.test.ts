import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as handleSeedDemo } from './seed-demo/route';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('Seed Demo Data Route - CRM, QMS, Warehouse, Production Samples', () => {
  let mockAdminDb: any;
  let mockBatch: any;
  let mockDocRef: any;
  let mockCompanyDocRef: any;
  let mockCompanySnap: any;

  beforeEach(() => {
    vi.clearAllMocks();

    (verifyUser as any).mockResolvedValue({
      userData: {
        uid: 'USER-ADMIN',
        user_name: '관리자',
        company_code: 'COMP-DEMO-001',
        role: 'master',
      },
    });

    mockDocRef = {
      id: 'DOC-SAMPLE-123',
    };

    mockBatch = {
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(true),
    };

    mockCompanySnap = {
      exists: true,
      data: vi.fn(() => ({})),
    };

    mockCompanyDocRef = {
      get: vi.fn().mockResolvedValue(mockCompanySnap),
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue(mockDocRef),
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
        }),
      }),
    };

    mockAdminDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue(mockCompanyDocRef),
      }),
    };

    (getAdminDb as any).mockReturnValue(mockAdminDb);
  });

  it('master 첫 호출 시 정상 시딩하고 201과 demo_seeded_at을 기록한다', async () => {
    const req = new Request('http://localhost/api/companies/seed-demo', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await handleSeedDemo(req as any);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.seededCounts.crmLeads).toBe(3);
    expect(json.seededCounts.crmCustomers).toBe(3);
    expect(json.seededCounts.crmOpportunities).toBe(3);
    expect(json.seededCounts.qmsInspections).toBe(3);
    expect(json.seededCounts.qmsNcrs).toBe(2);
    expect(json.seededCounts.qmsCapas).toBe(1);
    expect(json.seededCounts.qmsCoas).toBe(1);
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);
    expect(mockBatch.set).toHaveBeenCalledWith(
      mockCompanyDocRef,
      expect.objectContaining({ demo_seeded_at: expect.anything() }),
      { merge: true }
    );
  });

  it('staff 역할인 경우 403을 반환하고 batch commit이 0회 호출된다', async () => {
    (verifyUser as any).mockResolvedValue({
      userData: {
        uid: 'USER-STAFF',
        user_name: '일반직원',
        company_code: 'COMP-DEMO-001',
        role: 'staff',
      },
    });

    const req = new Request('http://localhost/api/companies/seed-demo', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await handleSeedDemo(req as any);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain('권한');
    expect(mockBatch.commit).not.toHaveBeenCalled();
    expect(mockAdminDb.batch).not.toHaveBeenCalled();
  });

  it('이미 시딩된 회사(demo_seeded_at 존재)는 409를 반환하고 batch set이 0회 호출된다', async () => {
    mockCompanySnap.data.mockReturnValue({
      demo_seeded_at: '2026-09-01T00:00:00Z',
    });

    const req = new Request('http://localhost/api/companies/seed-demo', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await handleSeedDemo(req as any);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toContain('이미 데모 데이터가 시딩된');
    expect(mockBatch.set).not.toHaveBeenCalled();
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });
});
