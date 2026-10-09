import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET, POST } from './route';

describe('/api/finance/vat private security tests (TI-S1)', () => {
  let mockDocSet: any;
  let configData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VAT_ENCRYPTION_SECRET = 'super-secret-vat-encryption-key-32b';
    mockDocSet = vi.fn().mockResolvedValue(undefined);
    configData = { enabled: true, provider: 'POPBILL', apiKey: 'existing-secret-key' };

    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => configData,
        }),
        set: mockDocSet,
      })),
      collection: vi.fn(() => ({
        limit: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ docs: [] }),
        })),
      })),
    });
  });

  describe('GET security & apiKey privacy', () => {
    it('재무 조회 권한 없는 직원은 403 FORBIDDEN 거부', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u_staff_nofinance',
        userData: { company_code: 'COMP-A', role: 'staff' },
      });
      mocks.checkViewPermission.mockResolvedValue(false);

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('재무 조회 권한이 없습니다.');
      expect(json.code).toBe('FORBIDDEN');
    });

    it('master 권한자는 200 성공 및 응답에 apiKey 키 자체가 없고 hasApiKey: true 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u_master',
        userData: { company_code: 'COMP-A', role: 'master' },
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect('apiKey' in json.apiConfig).toBe(false);
      expect(json.apiConfig.hasApiKey).toBe(true);
    });

    it('저장된 apiKey가 없을 때 hasApiKey: false 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u_master',
        userData: { company_code: 'COMP-A', role: 'master' },
      });
      configData = { enabled: false, provider: 'POPBILL', apiKey: '' };

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect('apiKey' in json.apiConfig).toBe(false);
      expect(json.apiConfig.hasApiKey).toBe(false);
    });

    it('uid 없는 인증 결과는 401 반환 및 apiConfig 응답 0', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-A', role: 'master' },
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(401);
      const json = await res.json();
      expect('apiConfig' in json).toBe(false);
    });

    it('role 없는 사용자는 403 거부 및 apiConfig 응답 0', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u_norole',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkViewPermission.mockResolvedValue(false);

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/vat'));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('재무 조회 권한이 없습니다.');
      expect(json.code).toBe('FORBIDDEN');
      expect('apiConfig' in json).toBe(false);
    });
  });

  describe('POST UPDATE_CONFIG apiKey overwrite protection', () => {
    it('빈 apiKey로 요청 시 기존 키 유지 (저장 객체에 apiKey 필드 없음)', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u_admin',
        userData: { company_code: 'COMP-A', role: 'admin' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/vat', {
          method: 'POST',
          body: JSON.stringify({
            action: 'UPDATE_CONFIG',
            apiConfig: { enabled: true, provider: 'POPBILL', apiKey: '' },
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(mockDocSet).toHaveBeenCalledTimes(1);
      const setArg = mockDocSet.mock.calls[0][0];
      expect('apiKey' in setArg).toBe(false);
      expect(setArg.enabled).toBe(true);
    });

    it('값 있는 apiKey로 요청 시 정상 저장', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'u_admin',
        userData: { company_code: 'COMP-A', role: 'admin' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/vat', {
          method: 'POST',
          body: JSON.stringify({
            action: 'UPDATE_CONFIG',
            apiConfig: { enabled: true, provider: 'POPBILL', apiKey: 'new-secure-api-key' },
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(mockDocSet).toHaveBeenCalledTimes(1);
      const setArg = mockDocSet.mock.calls[0][0];
      expect(setArg.apiKey).toBe('new-secure-api-key');
    });
  });
});
