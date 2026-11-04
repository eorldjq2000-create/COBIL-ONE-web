import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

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
  const mockFeatureFlagsDoc = vi.fn((_id?: string) => ({ set: mockSet, get: mockFeatureFlagsDocGet }));
  const mockSettingsCollection = vi.fn((_name?: string) => ({ doc: mockFeatureFlagsDoc }));
  const mockCompanyDocGet = vi.fn();
  const mockCompanyDoc = vi.fn((_id?: string) => ({ get: mockCompanyDocGet, collection: mockSettingsCollection }));
  const mockCollection = vi.fn((_name?: string) => ({ doc: mockCompanyDoc }));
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

const superAdminSession = {
  uid: 'super_admin_1',
  email: 'super@cobil.kr',
  role: 'admin',
  sessionToken: 'token',
  superAdmin: true,
};

const regularAdminSession = {
  ...superAdminSession,
  uid: 'regular_admin_1',
  email: 'regular@cobil.kr',
  superAdmin: false,
};

function createPutReq(body: any) {
  return new NextRequest('http://localhost:3000/api/admin/feature-flags', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('feature-flags docAiPilot route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
    mockCompanyDocGet.mockResolvedValue({ exists: true });
    mockFeatureFlagsDocGet.mockResolvedValue({ exists: true, data: () => ({ docAiPilot: true, isDemoMode: false }) });
  });

  describe('PUT docAiPilot', () => {
    it('일반 관리자 -> 403 및 쓰기 0회', async () => {
      vi.mocked(verifyAdmin).mockResolvedValueOnce(regularAdminSession);
      const res = await PUT(createPutReq({ company_code: 'COMP_A', docAiPilot: true }));
      expect(res.status).toBe(403);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('최고관리자 200, set 인자 정확 ({docAiPilot:true},{merge:true}), 감사 액션, 응답', async () => {
      const res = await PUT(createPutReq({ company_code: 'COMP_A', docAiPilot: true }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, company_code: 'COMP_A', docAiPilot: true });
      expect(mockSet).toHaveBeenCalledWith({ docAiPilot: true }, { merge: true });
      const setArg = mockSet.mock.calls[0][0];
      expect(setArg).not.toHaveProperty('isDemoMode');
      expect(logAuditEvent).toHaveBeenCalledWith('SET_COMPANY_DOC_AI_PILOT', superAdminSession, {
        targetId: 'Companies/COMP_A/Settings/FeatureFlags',
        docAiPilot: true,
      });
    });

    it('존재하지 않는 회사 -> 404 및 쓰기 0회', async () => {
      mockCompanyDocGet.mockResolvedValueOnce({ exists: false });
      const res = await PUT(createPutReq({ company_code: 'UNKNOWN', docAiPilot: true }));
      expect(res.status).toBe(404);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('잘못된 본문 변형 5종 -> 400 및 쓰기 0회', async () => {
      const badBodies = [
        { company_code: 'COMP_A', docAiPilot: 'true' },
        { company_code: 'COMP_A', docAiPilot: true, isDemoMode: true },
        { docAiPilot: true },
        { company_code: '../x', docAiPilot: true },
        { company_code: 'COMP_A', unknown: true },
      ];
      for (const b of badBodies) {
        const res = await PUT(createPutReq(b));
        expect(res.status).toBe(400);
        expect(mockSet).not.toHaveBeenCalled();
      }
    });
  });

  describe('GET flag parameter', () => {
    it('flag=docAiPilot -> {docAiPilot:true}', async () => {
      mockFeatureFlagsDocGet.mockResolvedValueOnce({ exists: true, data: () => ({ docAiPilot: true }) });
      const req = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=COMP_A&flag=docAiPilot');
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ docAiPilot: true });
    });

    it('flag=isDemoMode -> {isDemoMode:true}', async () => {
      mockFeatureFlagsDocGet.mockResolvedValueOnce({ exists: true, data: () => ({ isDemoMode: true }) });
      const req = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=COMP_A&flag=isDemoMode');
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ isDemoMode: true });
    });

    it('flag=other -> 400 INVALID_PARAM', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=COMP_A&flag=other');
      const res = await GET(req);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('INVALID_PARAM');
    });

    it('flag 파라미터 없음 -> {isDemoMode:true} (기존 호환)', async () => {
      mockFeatureFlagsDocGet.mockResolvedValueOnce({ exists: true, data: () => ({ isDemoMode: true, docAiPilot: true }) });
      const req = new NextRequest('http://localhost:3000/api/admin/feature-flags?company_code=COMP_A');
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ isDemoMode: true });
    });
  });
});
