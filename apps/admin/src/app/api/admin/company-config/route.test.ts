import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockCompanyGet = vi.fn();
const mockConfigGet = vi.fn();
const mockConfigSet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockCompanyGet,
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ get: mockConfigGet, set: mockConfigSet })),
        })),
      })),
    })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP', delete: () => 'MOCK_DELETE' },
}));

const superAdminSession = { uid: 'super_admin_1', email: 'super@cobil.kr', role: 'admin', superAdmin: true, sessionToken: 'token_super' };
const normalAdminSession = { uid: 'normal_admin_1', email: 'normal@cobil.kr', role: 'admin', superAdmin: false, sessionToken: 'token_normal' };

describe('Admin Company Config API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
  });

  it('1: should return 403 and perform 0 writes when caller is not superAdmin', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/company-config', {
      method: 'POST',
      body: JSON.stringify({
        companyId: 'comp_123',
        settings: { card_enabled: true },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockConfigSet).not.toHaveBeenCalled();
  });

  it('2: should return 404 and perform 0 writes when company does not exist', async () => {
    mockCompanyGet.mockResolvedValue({ exists: false });
    const req = new NextRequest('http://localhost:3000/api/admin/company-config', {
      method: 'POST',
      body: JSON.stringify({
        companyId: 'comp_non_existent',
        settings: { card_enabled: true },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mockConfigSet).not.toHaveBeenCalled();
  });

  it('3: should return 400 and perform 0 writes when disallowed key like codef_client_secret is passed', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true });
    const req = new NextRequest('http://localhost:3000/api/admin/company-config', {
      method: 'POST',
      body: JSON.stringify({
        companyId: 'comp_123',
        settings: {
          card_enabled: true,
          codef_client_secret: 'LEAKED_SECRET',
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockConfigSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toContain('DISALLOWED_SETTING_KEY');
  });

  it('4: should save to Companies/{cc}/config/apis with merge option and log audit', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true });
    mockConfigGet.mockResolvedValue({
      exists: true,
      data: () => ({ card_enabled: false, tax_invoice_enabled: false }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/company-config', {
      method: 'POST',
      body: JSON.stringify({
        companyId: 'comp_test_77',
        settings: { card_enabled: true, tax_invoice_enabled: true },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockConfigSet).toHaveBeenCalledTimes(1);
    expect(mockConfigSet).toHaveBeenCalledWith(
      expect.objectContaining({
        card_enabled: true,
        tax_invoice_enabled: true,
        updated_at: 'MOCK_TIMESTAMP',
        updated_by: 'super@cobil.kr',
      }),
      { merge: true }
    );
    expect(logAuditEvent).toHaveBeenCalledWith(
      'COMPANY_API_TOGGLE',
      superAdminSession,
      expect.objectContaining({
        companyId: 'comp_test_77',
        before: { card_enabled: false, tax_invoice_enabled: false },
        after: { card_enabled: true, tax_invoice_enabled: true },
      })
    );
  });

  it('5: GET should return 404 if company does not exist', async () => {
    mockCompanyGet.mockResolvedValue({ exists: false });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/company-config?companyId=comp_unknown'));
    expect(res.status).toBe(404);
  });

  it('6: GET should return current toggle states from Companies/{cc}/config/apis', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true });
    mockConfigGet.mockResolvedValue({
      exists: true,
      data: () => ({ card_enabled: true, tax_invoice_enabled: false }),
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/admin/company-config?companyId=comp_ok'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ card_enabled: true, tax_invoice_enabled: false });
  });

  it('7: GET should return null for unset keys (falling back to global defaults)', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true });
    mockConfigGet.mockResolvedValue({ exists: true, data: () => ({}) });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/company-config?companyId=comp_unset'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ card_enabled: null, tax_invoice_enabled: null });
  });

  it('8: POST should set FieldValue.delete() when value is null to revert to global defaults', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true });
    mockConfigGet.mockResolvedValue({ exists: true, data: () => ({ card_enabled: true }) });
    const req = new NextRequest('http://localhost:3000/api/admin/company-config', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_del', settings: { card_enabled: null } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockConfigSet).toHaveBeenCalledWith(
      expect.objectContaining({ card_enabled: 'MOCK_DELETE' }),
      { merge: true }
    );
  });

  it('9: POST should only merge keys that are explicitly provided in settings', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true });
    mockConfigGet.mockResolvedValue({ exists: true, data: () => ({}) });
    const req = new NextRequest('http://localhost:3000/api/admin/company-config', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_single', settings: { card_enabled: true } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const passedUpdate = vi.mocked(mockConfigSet).mock.calls[0][0];
    expect(passedUpdate).toHaveProperty('card_enabled', true);
    expect(passedUpdate).not.toHaveProperty('tax_invoice_enabled');
  });
});
