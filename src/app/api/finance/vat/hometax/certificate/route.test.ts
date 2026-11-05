import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  buildHometaxProvider: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/lib/finance/taxInvoice/hometaxProviderFactory.server', () => ({
  buildHometaxProvider: mocks.buildHometaxProvider,
}));

import { GET } from './route';

describe('GET /api/finance/vat/hometax/certificate', () => {
  const req = new NextRequest('http://localhost:3000/api/finance/vat/hometax/certificate');

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => ({ biz_no: '220-81-62517' }),
        }),
      }),
    });
  });

  it('returns configured: false when provider is not configured', async () => {
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: false,
      code: 'PROVIDER_NOT_CONFIGURED',
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.configured).toBe(false);
    expect(json.code).toBe('PROVIDER_NOT_CONFIGURED');
  });

  it('returns registered: true with expiration and popupUrl when registered', async () => {
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      provider: {
        checkCertificate: vi.fn().mockResolvedValue({ ok: true, registered: true, expiration: '2028-12-31' }),
        getCertificatePopUpURL: vi.fn().mockResolvedValue({ ok: true, url: 'https://popbill.com/cert' }),
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.configured).toBe(true);
    expect(json.registered).toBe(true);
    expect(json.expiration).toBe('2028-12-31');
    expect(json.popupUrl).toBe('https://popbill.com/cert');
  });

  it('returns registered: false when certificate is not registered', async () => {
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      provider: {
        checkCertificate: vi.fn().mockResolvedValue({ ok: true, registered: false }),
        getCertificatePopUpURL: vi.fn().mockResolvedValue({ ok: true, url: 'https://popbill.com/cert-register' }),
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.registered).toBe(false);
    expect(json.popupUrl).toBe('https://popbill.com/cert-register');
  });

  it('returns 400 BIZ_NO_REQUIRED with 0 provider calls when biz_no is invalid or missing', async () => {
    const mockCheck = vi.fn();
    const mockGetUrl = vi.fn();
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      provider: {
        checkCertificate: mockCheck,
        getCertificatePopUpURL: mockGetUrl,
      },
    });
    mocks.getAdminDb.mockReturnValue({
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => ({ biz_no: '' }),
        }),
      }),
    });

    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('BIZ_NO_REQUIRED');
    expect(mockCheck).not.toHaveBeenCalled();
    expect(mockGetUrl).not.toHaveBeenCalled();
  });
});
