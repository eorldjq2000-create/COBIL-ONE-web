// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import TradeV2Provider from '@/components/trade/TradeV2Provider';
import ImportSettlementTab from '@/components/trade/imports/ImportSettlementTab';
import ImportsPage from '../page';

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

describe('Imports UI (v2)', () => {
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

  it('renders import-shipments list with listColumns and rejects fabricated columns', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [{ id: '22222222-2222-4222-8222-222222222222', row_version: 1, legal_name: '글로벌공급사', trade_name: '글로벌공급사', party_code: 'P01' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/import-shipments')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333', row_version: 1, document_no: 'IMS-2026-001',
            supplier_id: '22222222-2222-4222-8222-222222222222', incoterm: 'CIF', vessel_or_flight: 'VESSEL-KOREA',
            shipped_on: '2026-11-05', arrived_on: '2026-11-15', status: 'CUSTOMS_CLEARED', fabricated_phantom_field: 'PHANTOM_SHIPMENT_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<ImportsPage />);

    await waitFor(() => {
      expect(screen.getByText('IMS-2026-001')).toBeDefined();
    });
    expect(screen.getByText('글로벌공급사')).toBeDefined();
    expect(screen.getByText('VESSEL-KOREA')).toBeDefined();
    expect(screen.getAllByText('통관완료').length).toBeGreaterThan(1);
    expect(screen.queryByText('PHANTOM_SHIPMENT_COL')).toBeNull();
  });

  it('submits new import shipment with Idempotency-Key to /api/v2/r/import-shipments', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [{ id: '22222222-2222-4222-8222-222222222222', row_version: 1, legal_name: '글로벌공급사', trade_name: '글로벌공급사', party_code: 'P01' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/import-shipments') && method === 'POST') {
        return jsonResponse({
          id: '44444444-4444-4444-8444-444444444444', row_version: 1, document_no: 'IMS-2026-002',
          supplier_id: '22222222-2222-4222-8222-222222222222', incoterm: null, vessel_or_flight: null,
          shipped_on: null, arrived_on: null, status: 'PLANNED',
        }, 201);
      }
      if (url.includes('/api/v2/r/import-shipments')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<ImportsPage />);

    await waitFor(() => {
      expect(screen.getByText('수입 건 등록')).toBeDefined();
    });

    fireEvent.click(screen.getByText('수입 건 등록'));

    await waitFor(() => {
      expect(screen.getByText('신규 수입 등록')).toBeDefined();
    });

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: '22222222-2222-4222-8222-222222222222' } });

    const submitBtn = screen.getAllByRole('button', { name: '수입 건 등록' })[1];
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(call => {
        const u = String(call[0]);
        const m = call[1]?.method?.toUpperCase();
        return u.includes('/api/v2/r/import-shipments') && m === 'POST';
      });
      expect(postCall).toBeDefined();
      const headers = new Headers(postCall![1]?.headers);
      expect(headers.get('Idempotency-Key')).toBeTruthy();
    });
  });

  it('submits FX settlement via POST /api/v2/trade/imports/[id]/settle when received', async () => {
    const receivedShipment: any = {
      id: '33333333-3333-4333-8333-333333333333', row_version: 3, document_no: 'IMS-2026-001',
      supplier_id: '22222222-2222-4222-8222-222222222222', supplier_name: '공급사',
      incoterm: 'CIF', vessel_or_flight: 'VESSEL-1', shipped_on: '2026-11-01', arrived_on: '2026-11-10', status: 'RECEIVED',
    };
    let settleRes: any = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes(`/api/v2/trade/imports/${receivedShipment.id}/settle`) && method === 'POST') {
        if (companyId !== '11111111-1111-4111-8111-111111111111') return jsonResponse({ error: 'FORBIDDEN' }, 403);
        settleRes = { status: 200, body: { status: 'SETTLED' } };
        return jsonResponse({ id: receivedShipment.id, status: 'SETTLED', row_version: 4 }, 200);
      }
      return jsonResponse({});
    });

    render(
      <TradeV2Provider>
        <ImportSettlementTab t={(k: string) => k} shipment={receivedShipment} onUpdate={vi.fn()} />
      </TradeV2Provider>
    );

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: '외화 결제 실행' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    const inputs = screen.getAllByRole('textbox');
    fireEvent.change(inputs[1], { target: { value: '10000.00' } });
    fireEvent.change(inputs[2], { target: { value: '1350.50' } });
    fireEvent.click(screen.getByRole('button', { name: '외화 결제 실행' }));

    await waitFor(() => {
      expect(settleRes).not.toBeNull();
      expect(settleRes.status).toBe(200);
      expect(settleRes.body.status).toBe('SETTLED');
    });
  });
});
