import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, PUT } from './route';

describe('API /api/companies/profile', () => {
  let mockCompanyUpdate: ReturnType<typeof vi.fn>;
  let mockCompanyGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyUpdate = vi.fn().mockResolvedValue(true);
    mockCompanyGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        company_name: '코빌원 본사',
        document_profile: {
          company_name: '코빌원 주식회사',
          biz_no: '1234567890',
        },
      }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn((_docId: string) => ({
              get: mockCompanyGet,
              update: mockCompanyUpdate,
            })),
          };
        }
        return { doc: vi.fn() };
      }),
    });
  });

  function makeReq(method: 'GET' | 'PUT', body?: unknown) {
    return new NextRequest('http://localhost/api/companies/profile', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  describe('GET /api/companies/profile', () => {
    it('인증 실패 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
      const res = await GET(makeReq('GET'));
      expect(res.status).toBe(401);
    });

    it('회사 일반 사용자가 프로필을 정상 조회한다', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      });
      const res = await GET(makeReq('GET'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.profile.company_name).toBe('코빌원 주식회사');
    });

    it('document_profile이 없을 때 company_name만 반환한다', async () => {
      mockCompanyGet.mockResolvedValueOnce({
        exists: true,
        data: () => ({ company_name: '단독회사명' }),
      });
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP_A', role: 'staff' },
      });
      const res = await GET(makeReq('GET'));
      const json = await res.json();
      expect(json.profile).toEqual({ company_name: '단독회사명' });
    });
  });

  describe('PUT /api/companies/profile', () => {
    const validProfile = {
      company_name: '코빌원 주식회사',
      biz_no: '123-45-67890',
      ceo_name: '홍길동',
      address: '서울시 테헤란로 1',
      phone: '02-123-4567',
      email: 'admin@cobil.io',
      logo_data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      seal_data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    };

    it('인증 실패 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
      const res = await PUT(makeReq('PUT', validProfile));
      expect(res.status).toBe(401);
      expect(mockCompanyUpdate).not.toHaveBeenCalled();
    });

    it('일반 사원은 403 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'staff-1',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      });
      const res = await PUT(makeReq('PUT', validProfile));
      expect(res.status).toBe(403);
      expect(mockCompanyUpdate).not.toHaveBeenCalled();
    });

    it('유효하지 않은 데이터 입력 시 400 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'admin-1',
        userData: { company_code: 'COMP_A', role: 'admin' },
      });
      const res = await PUT(makeReq('PUT', { ...validProfile, company_name: '' }));
      expect(res.status).toBe(400);
      expect(mockCompanyUpdate).not.toHaveBeenCalled();
    });

    it('master / admin / 대표 권한으로 저장 시 document_profile과 corporate_seal_url만 업데이트한다', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'ceo-1',
        userData: { company_code: 'COMP_A', role: 'user', rank: '대표' },
      });

      const res = await PUT(makeReq('PUT', validProfile));
      expect(res.status).toBe(200);
      expect(mockCompanyUpdate).toHaveBeenCalledTimes(1);

      const [updatedPayload] = mockCompanyUpdate.mock.calls[0];
      const updatedKeys = Object.keys(updatedPayload).sort();
      expect(updatedKeys).toEqual(['corporate_seal_url', 'document_profile']);
      expect(updatedPayload.document_profile.company_name).toBe('코빌원 주식회사');
      expect(updatedPayload.document_profile.biz_no).toBe('1234567890');
      expect(updatedPayload.corporate_seal_url).toBe(validProfile.seal_data_url);
    });
  });
});
