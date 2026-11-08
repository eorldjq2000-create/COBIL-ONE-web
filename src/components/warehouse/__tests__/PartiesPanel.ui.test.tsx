// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import PartiesPanel from '../clients/PartiesPanel';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('PartiesPanel UI (v2)', () => {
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

  it('renders parties list with listColumns and rejects phantom columns', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [{
            id: '22222222-2222-4222-8222-222222222222',
            row_version: 1,
            party_code: 'PTY-001',
            legal_name: '테스트상사(주)',
            trade_name: '테스트상사',
            tax_number: '1234567890',
            phantom_field: 'PHANTOM_PARTY_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<PartiesPanel />);

    await waitFor(() => {
      expect(screen.getByText('PTY-001')).toBeDefined();
    });
    expect(screen.getByText('테스트상사(주)')).toBeDefined();
    expect(screen.getByText('테스트상사')).toBeDefined();
    expect(screen.queryByText('PHANTOM_PARTY_COL')).toBeNull();
  });

  it('submits new party with Idempotency-Key and payload', async () => {
    let capturedBody: any = null;
    let capturedHeaders: Headers | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/parties')) {
        if (method === 'POST') {
          capturedHeaders = new Headers(init?.headers);
          capturedBody = JSON.parse(String(init?.body));
          return jsonResponse({ id: '33333333-3333-4333-8333-333333333333', row_version: 1 });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<PartiesPanel />);

    await waitFor(() => {
      const btn = screen.getByText('새 거래처 등록') as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    fireEvent.click(screen.getByText('새 거래처 등록'));

    fireEvent.change(screen.getByLabelText(/거래처 코드/), { target: { value: 'PTY-NEW-01' } });
    fireEvent.change(screen.getByLabelText(/회사명/), { target: { value: '신규상사(주)' } });
    fireEvent.change(screen.getByLabelText(/상호명/), { target: { value: '신규상사' } });

    fireEvent.click(screen.getByText('거래처 저장'));

    await waitFor(() => {
      expect(capturedBody).not.toBeNull();
    });

    expect(capturedHeaders?.get('Idempotency-Key')).toBeTruthy();
    expect(capturedBody.party_code).toBe('PTY-NEW-01');
    expect(capturedBody.legal_name).toBe('신규상사(주)');
    expect(capturedBody.trade_name).toBe('신규상사');
  });
});
