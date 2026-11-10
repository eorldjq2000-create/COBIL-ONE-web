// @vitest-environment jsdom
import React from 'react';
import { render, screen, renderHook, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { useEdiPartners } from '@/hooks/scm/useEdiPartners';
import EdiPartnerList from '@/components/SCM/edi/EdiPartnerList';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01', company_id: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

describe('EDI Settings UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should create partner via /api/v2/r/edi-partners and save credentials via /api/v2/edi/partners/[id]/credentials', async () => {
    const createRes = { status: 0, body: null as any };
    const secretRes = { status: 0, body: null as any };

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (url.includes('/api/v2/r/edi-partners') && method === 'GET') {
        if (!companyId) return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        return jsonResponse({ rows: [], limit: 200, offset: 0 }, 200);
      }

      if (url.includes('/api/v2/r/edi-partners') && method === 'POST') {
        if (!companyId) return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        const parsed = JSON.parse(String(init?.body || '{}'));
        createRes.status = 201;
        createRes.body = {
          id: 'partner-uuid-001',
          party_id: parsed.party_id || parsed.client_id,
          transport: parsed.transport,
          status: 'SETUP',
          row_version: 1,
        };
        return jsonResponse(createRes.body, 201);
      }

      if (url.includes('/api/v2/edi/partners/partner-uuid-001/credentials') && method === 'POST') {
        if (!companyId) return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        secretRes.status = 200;
        secretRes.body = { ok: true, credential_set: true };
        return jsonResponse(secretRes.body, 200);
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const { result } = renderHook(() => useEdiPartners(null));

    await act(async () => {
      await result.current.createPartner({
        client_id: 'client-uuid-001',
        transport: 'SFTP',
        sender_id: 'SENDER1',
        receiver_id: 'RECEIVER1',
      }, 'idem-key-1');
    });

    await act(async () => {
      await result.current.saveSecret('partner-uuid-001', 'password', 'CRED_KEY_01');
    });

    expect(createRes.status).toBe(201);
    expect(secretRes.status).toBe(200);
    expect(secretRes.body.credential_set).toBe(true);
  });

  it('notifies preparing status for connection test when v2 test route is pending', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (!headers.get('x-company-id')) return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
      if (url.includes('/api/v2/r/edi-partners')) return jsonResponse({ rows: [] }, 200);
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const { result } = renderHook(() => useEdiPartners(null));
    let testRes: any;
    await act(async () => {
      testRes = await result.current.runConnectionTest('partner-uuid-001');
    });

    expect(testRes.ok).toBe(false);
    expect(testRes.code).toBe('SERVICE_PREPARING');
  });

  it('transitions partner status via /transition and updates via PATCH', async () => {
    let transitionCalled = false;
    let patchCalled = false;
    let cancelCalled = false;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (!headers.get('x-company-id')) return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);

      if (url.includes('/api/v2/r/edi-partners/p-1/transition') && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.to === 'TEST') {
          transitionCalled = true;
          return jsonResponse({ id: 'p-1', status: 'TEST', row_version: 2 }, 200);
        }
      }
      if (url.includes('/api/v2/r/edi-partners/p-1/cancel') && method === 'POST') {
        cancelCalled = true;
        return jsonResponse({ id: 'p-1', status: 'CANCELLED' }, 200);
      }
      if (url.includes('/api/v2/r/edi-partners/p-1') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.row_version === 1) {
          patchCalled = true;
          return jsonResponse({ id: 'p-1', row_version: 2 }, 200);
        }
      }
      if (url.includes('/api/v2/r/edi-partners/p-1') && method === 'GET') {
        return jsonResponse({ id: 'p-1', status: 'SETUP', row_version: 1 }, 200);
      }
      if (url.includes('/api/v2/r/edi-partners') && method === 'GET') {
        return jsonResponse({ rows: [{ id: 'p-1', status: 'SETUP', row_version: 1 }] }, 200);
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const { result } = renderHook(() => useEdiPartners('p-1'));
    await act(async () => { await result.current.loadPartner('p-1'); });

    await act(async () => { await result.current.updatePartner('p-1', { transport: 'SFTP' }); });
    expect(patchCalled).toBe(true);

    await act(async () => { await result.current.transitionStatus('p-1', 'TO_TEST'); });
    expect(transitionCalled).toBe(true);

    await act(async () => { await result.current.archivePartner('p-1', 1); });
    expect(cancelCalled).toBe(true);
  });

  it('renders EdiPartnerList with v2 normalized partner fields', () => {
    const partner = {
      partner_id: 'partner-uuid-001',
      client_id: 'client-001',
      client_name: '테스트 거래처',
      transport: 'SFTP' as const,
      sender_id: 'SND',
      receiver_id: 'RCV',
      format: 'X12_004010' as const,
      require_lot: true,
      status: 'LIVE' as const,
      rev: 1,
      credential_set: true,
      has_secret: true,
    };

    render(
      <EdiPartnerList
        partners={[partner]}
        isLoading={false}
        canEdit={true}
        onSelect={vi.fn()}
        onOpenCreate={vi.fn()}
        onRetry={vi.fn()}
      />
    );

    expect(screen.getAllByText('테스트 거래처').length).toBeGreaterThan(0);
    expect(screen.getAllByText('운영').length).toBeGreaterThan(0);
  });
});
