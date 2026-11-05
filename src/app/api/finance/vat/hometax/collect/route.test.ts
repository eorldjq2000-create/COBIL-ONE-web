import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkRateLimit: vi.fn(),
  buildHometaxProvider: vi.fn(),
  collectHometaxPeriod: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/finance/taxInvoice/hometaxProviderFactory.server', () => ({
  buildHometaxProvider: mocks.buildHometaxProvider,
}));
vi.mock('@/services/finance/vat/hometaxService', () => ({
  collectHometaxPeriod: mocks.collectHometaxPeriod,
}));

import { POST } from './route';

describe('POST /api/finance/vat/hometax/collect', () => {
  const reqBody = { kind: 'SALES', quarter: '2026Q4' };
  const createReq = (body: any = reqBody) =>
    new NextRequest('http://localhost:3000/api/finance/vat/hometax/collect', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  let mockCompanyData: any = {};

  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyData = {
      biz_no: '220-81-62517',
      activeModules: {
        addon_hometax: { status: 'ACTIVE' },
      },
    };

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_user',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.getAdminDb.mockReturnValue({
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => mockCompanyData,
        }),
      }),
    });

    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      mode: 'mock',
      provider: {
        id: 'mock',
        checkCertificate: vi.fn().mockResolvedValue({ ok: true, registered: true }),
        getCertificatePopUpURL: vi.fn().mockResolvedValue({ ok: true, url: 'https://popbill.linkhub.co.kr/popup' }),
      },
    });

    mocks.collectHometaxPeriod.mockResolvedValue({
      ok: true,
      status: 'COMPLETED',
      jobId: 'JOB_123',
      inserted: 10,
      duplicates: 2,
      total: 12,
    });
  });

  it('rejects without canWriteFinance permission with 403', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_staff',
      userData: { company_code: 'COMP-1', role: 'staff' },
    });
    const res = await POST(createReq());
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('FORBIDDEN');
  });

  it('rejects with 403 ADDON_REQUIRED if addon_hometax is not active', async () => {
    mockCompanyData.activeModules = {};
    const res = await POST(createReq());
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('ADDON_REQUIRED');
  });

  it('rejects with 409 PROVIDER_NOT_CONFIGURED when provider is not configured', async () => {
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: false,
      code: 'PROVIDER_NOT_CONFIGURED',
    });
    const res = await POST(createReq());
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('PROVIDER_NOT_CONFIGURED');
  });

  it('rejects with 409 HOMETAX_CERT_REQUIRED and returns popup url when cert not registered', async () => {
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      mode: 'popbill',
      provider: {
        id: 'popbill',
        checkCertificate: vi.fn().mockResolvedValue({ ok: true, registered: false }),
        getCertificatePopUpURL: vi.fn().mockResolvedValue({ ok: true, url: 'https://popbill.linkhub.co.kr/cert-link' }),
      },
    });
    const res = await POST(createReq());
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('HOMETAX_CERT_REQUIRED');
    expect(json.url).toBe('https://popbill.linkhub.co.kr/cert-link');
  });

  it('returns 200 with collection results on normal flow', async () => {
    const res = await POST(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.status).toBe('COMPLETED');
    expect(json.inserted).toBe(10);
    expect(json.duplicates).toBe(2);
  });

  it('returns 400 BIZ_NO_REQUIRED with 0 provider calls and 0 collection writes when biz_no is invalid or missing', async () => {
    mockCompanyData.biz_no = '1234567890';
    const mockCheck = vi.fn();
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      provider: { checkCertificate: mockCheck },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('BIZ_NO_REQUIRED');
    expect(mockCheck).not.toHaveBeenCalled();
    expect(mocks.collectHometaxPeriod).not.toHaveBeenCalled();
  });
});
