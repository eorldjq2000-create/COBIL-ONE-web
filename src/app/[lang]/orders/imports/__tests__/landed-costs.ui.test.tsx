// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import TradeV2Provider from '@/components/trade/TradeV2Provider';
import ImportCostsAndLandedTab from '@/components/trade/imports/ImportCostsAndLandedTab';
import type { ImportShipment } from '@/components/trade/imports/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

describe('ImportCostsAndLandedTab UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  const mockShipment: ImportShipment = {
    id: '33333333-3333-4333-8333-333333333333',
    row_version: 1,
    document_no: 'IMS-2026-001',
    supplier_id: '22222222-2222-4222-8222-222222222222',
    supplier_name: '공급사',
    incoterm: 'CIF',
    vessel_or_flight: 'VESSEL-1',
    shipped_on: '2026-11-01',
    arrived_on: '2026-11-10',
    status: 'SHIPPED',
  };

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

  it('renders landed-costs with listColumns, shows pending for allocation calculation, and submits new cost via POST with Idempotency-Key', async () => {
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

      if (url.includes('/api/v2/r/landed-costs') && method === 'POST') {
        return jsonResponse({
          id: '55555555-5555-4555-8555-555555555555',
          row_version: 1,
          import_shipment_id: mockShipment.id,
          cost_type: '통관수수료',
          amount_krw: '150000',
          allocation_method: 'BY_VALUE',
          created_at: '2026-11-08T00:00:00Z',
        }, 201);
      }

      if (url.includes('/api/v2/r/landed-costs')) {
        return jsonResponse({
          rows: [{
            id: '44444444-4444-4444-8444-444444444444',
            row_version: 1,
            import_shipment_id: mockShipment.id,
            cost_type: '해상운임',
            amount_krw: 500000,
            allocation_method: 'BY_VALUE',
            created_at: '2026-11-07T00:00:00Z',
            phantom_extra_col: 'PHANTOM_LANDED_COL',
          }],
          limit: 200,
          offset: 0,
        });
      }

      return jsonResponse({});
    });

    render(
      <TradeV2Provider>
        <ImportCostsAndLandedTab t={(k) => k} shipment={mockShipment} onUpdate={vi.fn()} />
      </TradeV2Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('해상운임 · BY_VALUE')).toBeDefined();
    });

    expect(screen.getByText('500,000 원')).toBeDefined();
    expect(screen.getByText('부대비용 배부 계산·입고원가 반영은 준비 중입니다.')).toBeDefined();

    // 지어낸 필드 방지 단언
    expect(screen.queryByText('PHANTOM_LANDED_COL')).toBeNull();

    // 빈 값이면 버튼 비활성 단언
    const submitBtn = screen.getByRole('button', { name: '부대비용 저장' }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    // 부대비용 등록 폼 입력
    const costInput = screen.getByPlaceholderText('예: 해상운임, 보관료');
    fireEvent.change(costInput, { target: { value: '통관수수료' } });
    expect(submitBtn.disabled).toBe(true);

    const amountInput = screen.getAllByRole('textbox')[1];
    fireEvent.change(amountInput, { target: { value: '150000' } });
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find((call) => {
        const u = String(call[0]);
        const m = call[1]?.method?.toUpperCase();
        return u.includes('/api/v2/r/landed-costs') && m === 'POST';
      });
      expect(postCall).toBeDefined();
      const headers = new Headers(postCall![1]?.headers);
      expect(headers.get('Idempotency-Key')).toBeTruthy();
      const parsedBody = JSON.parse(String(postCall![1]?.body));
      expect(parsedBody.cost_type).toBe('통관수수료');
      expect(parsedBody.amount_krw).toBe('150000');
      expect(parsedBody.import_shipment_id).toBe(mockShipment.id);
    });
  });
});
