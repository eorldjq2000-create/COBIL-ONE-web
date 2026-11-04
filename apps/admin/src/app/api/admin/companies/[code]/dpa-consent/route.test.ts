import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

let mockIsAdmin = true;
let mockCompanyDoc: any = null;

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(async (req: Request) => {
    const auth = req.headers.get('authorization');
    if (!auth || !auth.includes('valid-token') || !mockIsAdmin) {
      const err: any = new Error('AUTH_FAILED');
      err.status = 401;
      throw err;
    }
    return { uid: 'admin-1', email: 'admin@cobil.kr', role: 'admin' };
  }),
  createErrorResponse: (msg: string, status = 400) =>
    new Response(JSON.stringify({ error: msg }), { status }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => {
      if (col === 'Companies') {
        return {
          doc: () => ({
            get: async () => ({
              exists: !!mockCompanyDoc,
              data: () => mockCompanyDoc,
            }),
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  },
}));

describe('Admin DPA Consent API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAdmin = true;
    mockCompanyDoc = {
      company_name: 'DPA 테스트사',
      business_number: '234-56-78901',
      dpa_agreed_at: new Date('2026-10-06T10:00:00.000Z'),
      dpa_version: '2026-10-06',
      master_uid: 'master_user_1',
    };
  });

  it('rejects unauthorized requests with 401', async () => {
    mockIsAdmin = false;
    const req = new NextRequest('http://localhost/api/admin/companies/COMP_001/dpa-consent');
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_001' }) });
    expect(res.status).toBe(401);
  });

  it('returns 404 when company does not exist', async () => {
    mockCompanyDoc = null;
    const req = new NextRequest('http://localhost/api/admin/companies/COMP_001/dpa-consent', {
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_001' }) });
    expect(res.status).toBe(404);
  });

  it('returns DPA consent info when company exists', async () => {
    const req = new NextRequest('http://localhost/api/admin/companies/COMP_001/dpa-consent', {
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_001' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.consent.company_code).toBe('COMP_001');
    expect(body.consent.company_name).toBe('DPA 테스트사');
    expect(body.consent.dpa_version).toBe('2026-10-06');
    expect(body.consent.business_number).toBe('234-56-78901');
    expect(body.consent.dpa_agreed_at).toBe('2026-10-06T10:00:00.000Z');
  });
});
