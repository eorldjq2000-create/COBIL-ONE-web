import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET as getIntegrations } from './route';
import { PUT as putSection } from './[section]/route';
import { PUT as putCompany } from '../companies/[code]/integrations/route';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: vi.fn((msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } })
  ),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/taxCrypto', () => ({
  encryptSecret: vi.fn((val: string) => `enc_${val}`),
  TaxCryptoError: class TaxCryptoError extends Error {
    code = 'KEY_NOT_CONFIGURED';
  },
}));

const mockDocSet = vi.fn().mockResolvedValue(undefined);
const mockDocGet = vi.fn();
const mockCollection = vi.fn(() => ({
  doc: vi.fn(() => ({
    get: mockDocGet,
    set: mockDocSet,
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
        set: mockDocSet,
      })),
    })),
  })),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: () => mockCollection(),
  },
}));

import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

describe('Admin Integrations API (ADM-F0)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/admin/integrations: 비밀값은 원문 노출 없이 마스킹 반환한다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'admin_1', superAdmin: false });
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        popbill_id: 'cobil_corp',
        popbill_auth_key_enc: 'secret_live_auth_key_1234',
        weather_key: 'weather_secret_key_8888',
      }),
    });

    const req = new Request('http://localhost/api/admin/integrations');
    const res = await getIntegrations(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.sections.tax_invoice).toBeDefined();

    const popbillKey = body.sections.tax_invoice.keys.find((k: any) => k.key === 'popbill_auth_key_enc');
    expect(popbillKey.secret).toBe(true);
    expect(popbillKey.set).toBe(true);
    expect(popbillKey.last4).toBe('1234');
    expect(JSON.stringify(body)).not.toContain('secret_live_auth_key');
  });

  it('PUT /api/admin/integrations/[section]: 일반 관리자는 403 차단되고 최고관리자만 변경 가능하다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'admin_1', superAdmin: false });
    const req = new Request('http://localhost/api/admin/integrations/weather', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weather_key: 'new_key' }),
    });
    const res = await putSection(req, { params: { section: 'weather' } });
    expect(res.status).toBe(403);
  });

  it('PUT /api/admin/integrations/[section]: 최고관리자가 변경 시 저장 및 감사로그가 기록된다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'super_1', superAdmin: true });
    const req = new Request('http://localhost/api/admin/integrations/weather', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weather_enabled: true, weather_key: 'new_kma_key_9999' }),
    });
    const res = await putSection(req, { params: { section: 'weather' } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(mockDocSet).toHaveBeenCalled();
    expect(logAuditEvent).toHaveBeenCalledWith('INTEGRATION_SECTION_UPDATED', expect.anything(), expect.objectContaining({
      section: 'weather',
    }));
  });

  it('PUT /api/admin/companies/[code]/integrations: 회사별 무역서류 파일럿 및 AI 리포트 스위치를 갱신한다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'super_1', superAdmin: true });
    const req = new Request('http://localhost/api/admin/companies/CORP01/integrations', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tradeDocPilot: true,
        auto_ai_report_enabled: true,
      }),
    });
    const res = await putCompany(req, { params: { code: 'CORP01' } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(logAuditEvent).toHaveBeenCalledWith('COMPANY_INTEGRATIONS_UPDATED', expect.anything(), expect.objectContaining({
      company_code: 'CORP01',
    }));
  });
});
