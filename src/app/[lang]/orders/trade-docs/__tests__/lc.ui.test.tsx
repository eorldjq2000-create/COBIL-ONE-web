// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import TradeLcPage from '../lc/page';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/components/SubscriptionGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('Trade LC UI (v2)', () => {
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

  it('renders letter-of-credits list with listColumns and rejects fabricated columns', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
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
      if (url.includes('/api/v2/r/letter-of-credits')) {
        return jsonResponse({
          rows: [{
            id: '11111111-1111-4111-8111-111111111111',
            row_version: 1,
            lc_no: 'LC-2026-001',
            party_id: '22222222-2222-4222-8222-222222222222',
            currency_code: 'USD',
            amount: '1000',
            expires_on: '2026-12-31',
            status: 'OPEN',
            fake_lc_field: 'FAKE_LC_EXTRA_VALUE',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<TradeLcPage />);

    await waitFor(() => {
      expect(screen.getByText('LC-2026-001')).toBeDefined();
    });
    expect(screen.getByText('1,000 USD')).toBeDefined();

    // 지어낸 필드 방지 단언
    expect(screen.queryByText('FAKE_LC_EXTRA_VALUE')).toBeNull();
  });

  it('selects applicant by legal_name and submits its party_id with Idempotency-Key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({ rows: [{
          id: '11111111-1111-4111-8111-111111111111', row_version: 1,
          party_code: 'PT-001', legal_name: '코빌 거래처', trade_name: null,
        }] });
      }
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
      if (url.includes('/api/v2/r/letter-of-credits') && method === 'POST') {
        return jsonResponse({
          id: '33333333-3333-4333-8333-333333333333',
          row_version: 1,
          lc_no: 'LC-NEW-777',
          party_id: '11111111-1111-4111-8111-111111111111',
          currency_code: 'USD',
          amount: '2500',
          expires_on: '2026-12-31',
          status: 'OPEN',
        }, 201);
      }
      if (url.includes('/api/v2/r/letter-of-credits')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<TradeLcPage />);

    await waitFor(() => {
      expect(screen.getByText('신용장 등록')).toBeDefined();
    });

    fireEvent.click(screen.getByText('신용장 등록'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '신용장 등록' })).toBeDefined();
    });

    const saveBtn = screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    // Fill required form fields
    const fieldMap: Record<string, string> = {
      '신용장 번호 *': 'LC-NEW-777',
      '개설 은행 *': 'KOOKMIN BANK',
      '수익자 *': 'BENEFICIARY CORP',
      '선적항 *': 'BUSAN',
      '도착항 *': 'LOS ANGELES',
      '금액 *': '2500',
      '통화 *': 'USD',
    };

    for (const [labelText, val] of Object.entries(fieldMap)) {
      const label = screen.getByText(labelText);
      const inputEl = label.parentElement?.querySelector('input');
      if (inputEl) fireEvent.change(inputEl, { target: { value: val } });
    }

    // Set date fields
    const dateLabels = ['선적 기한 *', '유효 기한 *'];
    for (const labelText of dateLabels) {
      const label = screen.getByText(labelText);
      const dateEl = label.parentElement?.querySelector('input[type="date"]');
      if (dateEl) fireEvent.change(dateEl, { target: { value: '2026-12-31' } });
    }

    expect(saveBtn.disabled).toBe(true);
    fireEvent.submit(saveBtn.closest('form')!);
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(0);
    const applicant = screen.getByRole('combobox', { name: /개설 의뢰인/ });
    const option = await screen.findByRole('option', { name: '코빌 거래처' }) as HTMLOptionElement;
    fireEvent.change(applicant, { target: { value: option.value } });
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(call => {
        const u = String(call[0]);
        const m = call[1]?.method?.toUpperCase();
        return u.includes('/api/v2/r/letter-of-credits') && m === 'POST';
      });
      expect(postCall).toBeDefined();
      const headers = new Headers(postCall![1]?.headers);
      expect(headers.get('Idempotency-Key')).toBeTruthy();
      const parsedBody = JSON.parse(String(postCall![1]?.body));
      expect(parsedBody.amount).toBe('2500');
      expect(parsedBody.party_id).toBe('11111111-1111-4111-8111-111111111111');
    });
  });
});
