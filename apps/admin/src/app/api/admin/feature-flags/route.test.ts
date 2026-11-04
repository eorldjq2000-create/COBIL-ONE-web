import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from './route';
import { verifyAdmin, logAuditEvent, type AdminSession } from '@/lib/auth/verifyAdmin';

const {
  mockSet,
  mockFeatureFlagsDocGet,
  mockFeatureFlagsDoc,
  mockSettingsCollection,
  mockCompanyDocGet,
  mockCompanyDoc,
  mockCollection,
} = vi.hoisted(() => {
  const mockSet = vi.fn((..._args: unknown[]) => undefined);
  const mockFeatureFlagsDocGet = vi.fn();
  const mockFeatureFlagsDoc = vi.fn((_id?: string) => ({
    set: mockSet,
    get: mockFeatureFlagsDocGet,
  }));
  const mockSettingsCollection = vi.fn((_name?: string) => ({
    doc: mockFeatureFlagsDoc,
  }));
  const mockCompanyDocGet = vi.fn();
  const mockCompanyDoc = vi.fn((_id?: string) => ({
    get: mockCompanyDocGet,
    collection: mockSettingsCollection,
  }));
  const mockCollection = vi.fn((_name?: string) => ({
    doc: mockCompanyDoc,
  }));
  return {
    mockSet,
    mockFeatureFlagsDocGet,
    mockFeatureFlagsDoc,
    mockSettingsCollection,
    mockCompanyDocGet,
    mockCompanyDoc,
    mockCollection,
  };
});

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: mockCollection,
  },
}));

const superAdminSession: AdminSession = {
  uid: 'super_admin_1',
  email: 'super@cobil.kr',
  role: 'admin',
  superAdmin: true,
  sessionToken: 'token_super',
};

const normalAdminSession: AdminSession = {
  uid: 'normal_admin_1',
  email: 'normal@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token_normal',
};

describe('Admin Feature Flags API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
    mockCompanyDocGet.mockResolvedValue({ exists: true });
    mockFeatureFlagsDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ isDemoMode: true }),
    });
    mockSet.mockResolvedValue(undefined);
  });

  it('1: should return 401 when verifyAdmin fails with AUTH_MISSING', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(
      new Error('AUTH_MISSING: Authorization Bearer token is required.')
    );
    const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'COMP_A', isDemoMode: false }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(401);
    expect(mockSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('2: should return 403 and perform 0 writes when caller is not superAdmin', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'COMP_A', isDemoMode: false }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(403);
    expect(mockSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('3: should return 400 and perform 0 writes when payload has invalid schema', async () => {
    const invalidPayloads: unknown[] = [
      { company_code: 'COMP_A' },
      { isDemoMode: false },
      { company_code: 'COMP_A', isDemoMode: false, extra: 1 },
      { company_code: '../x', isDemoMode: false },
      { company_code: 'COMP_A', isDemoMode: 'false' },
      {},
      [],
    ];

    for (const payload of invalidPayloads) {
      vi.clearAllMocks();
      vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
      const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const res = await PUT(req);
      expect(res.status).toBe(400);
      expect(mockSet).not.toHaveBeenCalled();
      expect(logAuditEvent).not.toHaveBeenCalled();
    }
  });

  it('4: should update isDemoMode to false, log audit event, and return 200', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'COMP_A', isDemoMode: false }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(mockCollection).toHaveBeenCalledWith('Companies');
    expect(mockCompanyDoc).toHaveBeenCalledWith('COMP_A');
    expect(mockSettingsCollection).toHaveBeenCalledWith('Settings');
    expect(mockFeatureFlagsDoc).toHaveBeenCalledWith('FeatureFlags');
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(mockSet).toHaveBeenCalledWith({ isDemoMode: false }, { merge: true });
    expect(logAuditEvent).toHaveBeenCalledWith('SET_COMPANY_DEMO_MODE', superAdminSession, {
      targetId: 'Companies/COMP_A/Settings/FeatureFlags',
      isDemoMode: false,
    });
    expect(await res.json()).toEqual({ ok: true, company_code: 'COMP_A', isDemoMode: false });
  });

  it('5: should update isDemoMode to true, log audit event, and return 200', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'COMP_B', isDemoMode: true }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(mockCollection).toHaveBeenCalledWith('Companies');
    expect(mockCompanyDoc).toHaveBeenCalledWith('COMP_B');
    expect(mockSettingsCollection).toHaveBeenCalledWith('Settings');
    expect(mockFeatureFlagsDoc).toHaveBeenCalledWith('FeatureFlags');
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(mockSet).toHaveBeenCalledWith({ isDemoMode: true }, { merge: true });
    expect(logAuditEvent).toHaveBeenCalledWith('SET_COMPANY_DEMO_MODE', superAdminSession, {
      targetId: 'Companies/COMP_B/Settings/FeatureFlags',
      isDemoMode: true,
    });
    expect(await res.json()).toEqual({ ok: true, company_code: 'COMP_B', isDemoMode: true });
  });

  it('6: should return 404 and perform 0 writes when company does not exist', async () => {
    mockCompanyDocGet.mockResolvedValueOnce({ exists: false });
    const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'NO_COMP', isDemoMode: true }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(404);
    expect(mockSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('7: should return isDemoMode on GET or 400 if invalid parameter', async () => {
    const req1 = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=COMP_A');
    const res1 = await GET(req1);
    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({ isDemoMode: true });

    mockFeatureFlagsDocGet.mockResolvedValueOnce({ exists: false });
    const req2 = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=COMP_A');
    const res2 = await GET(req2);
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual({ isDemoMode: false });

    const req3 = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=../bad');
    const res3 = await GET(req3);
    expect(res3.status).toBe(400);

    const req4 = new NextRequest('http://localhost:3000/api/admin/feature-flags');
    const res4 = await GET(req4);
    expect(res4.status).toBe(400);
  });

  it('8: should never write to SystemSettings collection on PUT in any case', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/feature-flags', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'COMP_A', isDemoMode: true }),
    });
    await PUT(req);
    expect(mockCollection).not.toHaveBeenCalledWith('SystemSettings');
  });
});
