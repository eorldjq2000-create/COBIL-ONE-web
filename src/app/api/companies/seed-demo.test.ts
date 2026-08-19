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

  beforeEach(() => {
    vi.clearAllMocks();

    (verifyUser as any).mockResolvedValue({
      userData: {
        uid: 'USER-ADMIN',
        user_name: '관리자',
        company_code: 'COMP-DEMO-001',
      },
    });

    mockDocRef = {
      id: 'DOC-SAMPLE-123',
    };

    mockBatch = {
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(true),
    };

    mockAdminDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue(mockDocRef),
          }),
        }),
      }),
    };

    (getAdminDb as any).mockReturnValue(mockAdminDb);
  });

  it('신규 영업(CRM) 및 품질(QMS)을 포함한 전 모듈 데모 데이터를 Firestore에 일괄 생성한다', async () => {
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
    expect(mockBatch.commit).toHaveBeenCalled();
  });
});
