// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import { RentalClientPage } from '@/app/[lang]/collaboration/rental/RentalClientPage';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' },
    currentViewBranchId: null,
  }),
}));

const mockMe = {
  memberships: [{
    companyId: '11111111-1111-4111-8111-111111111111',
    memberId: '22222222-2222-4222-8222-222222222222',
    status: 'ACTIVE',
    validFrom: '2020-01-01',
    validTo: null,
  }],
};
const mockAssets = [{
  id: '55555555-5555-4555-8555-555555555555',
  asset_no: 'AST-001',
  item_id: '66666666-6666-4666-8666-666666666666',
  status: 'AVAILABLE',
  created_at: '2026-11-08T09:00:00Z',
}];
const mockItems = [{ id: '66666666-6666-4666-8666-666666666666', name: '정수기 냉온 5호', sku: 'WATER-005' }];
const mockParties = [{ id: '44444444-4444-4444-8444-444444444444', legal_name: '한빛상사 주식회사' }];

describe('Rental UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
  });

  afterEach(() => {
    cleanup();
    subscribeSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('렌탈 계약 목록 및 연결 자산·거래처 렌더링, 지어낸 열 배제 단언', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return jsonResponse(mockMe);
      if (url.includes('/api/v2/r/rental-contracts')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            contract_no: 'RC-2026-0001',
            party_id: '44444444-4444-4444-8444-444444444444',
            rental_asset_id: '55555555-5555-4555-8555-555555555555',
            starts_on: '2026-01-01',
            ends_on: '2026-12-31',
            billing_cycle: 'MONTHLY',
            periodic_amount_krw: '150000',
            billing_day: 25,
            status: 'DRAFT',
            created_at: '2026-11-08T09:00:00Z',
            row_version: 1,
            phantom_rental_prop: 'PHANTOM_RENTAL_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/rental-assets')) return jsonResponse({ rows: mockAssets, limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/items')) return jsonResponse({ rows: mockItems, limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/parties')) return jsonResponse({ rows: mockParties, limit: 200, offset: 0 });
      return jsonResponse({});
    });

    render(<RentalClientPage />);

    await waitFor(() => {
      expect(screen.getByText('RC-2026-0001')).toBeDefined();
    });

    expect(screen.queryByText('PHANTOM_RENTAL_VAL')).toBeNull();
    expect(screen.getByText(/AST-001/)).toBeDefined();
    expect(screen.getByText(/정수기 냉온 5호/)).toBeDefined();
    expect(screen.getByText(/한빛상사 주식회사/)).toBeDefined();
    expect(screen.getByText(/150,000 원/)).toBeDefined();
  });

  it('계약 생성 모달 제출 시 Idempotency-Key와 함께 POST 요청 발송', async () => {
    let capturedMethod = '';
    let capturedHeaders: HeadersInit | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return jsonResponse(mockMe);
      if (url.includes('/api/v2/r/rental-contracts')) {
        if (init?.method === 'POST') {
          capturedMethod = init.method;
          capturedHeaders = init.headers;
          return jsonResponse({ id: '77777777-7777-4777-8777-777777777777', row_version: 1 });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/rental-assets')) return jsonResponse({ rows: mockAssets, limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/items')) return jsonResponse({ rows: mockItems, limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/parties')) return jsonResponse({ rows: mockParties, limit: 200, offset: 0 });
      return jsonResponse({});
    });

    render(<RentalClientPage />);

    await waitFor(() => {
      expect(screen.getByText('계약 등록')).toBeDefined();
    });

    fireEvent.click(screen.getByText('계약 등록'));

    await waitFor(() => {
      expect(screen.getByLabelText('계약번호')).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText('계약번호'), { target: { value: 'RC-NEW-001' } });
    fireEvent.change(screen.getByLabelText('렌탈 자산'), { target: { value: '55555555-5555-4555-8555-555555555555' } });
    fireEvent.change(screen.getByLabelText('거래처'), { target: { value: '44444444-4444-4444-8444-444444444444' } });
    fireEvent.change(screen.getByLabelText('계약 시작일'), { target: { value: '2026-02-01' } });
    fireEvent.change(screen.getByLabelText('청구 주기'), { target: { value: 'MONTHLY' } });
    fireEvent.change(screen.getByLabelText('정기 금액(원)'), { target: { value: '200000' } });

    fireEvent.click(screen.getByText('계약 저장'));

    await waitFor(() => {
      expect(capturedMethod).toBe('POST');
    });

    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('월 청구 관리 탭 전환 및 청구 일정 목록 렌더링 검증', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return jsonResponse(mockMe);
      if (url.includes('/api/v2/r/rental-contracts')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/rental-billing-schedules')) {
        return jsonResponse({
          rows: [{
            id: '88888888-8888-4888-8888-888888888888',
            rental_contract_id: '33333333-3333-4333-8333-333333333333',
            billing_date: '2026-03-25',
            amount_krw: '150000',
            idempotency_key: 'rental-schedule:33333333-3333-4333-8333-333333333333:2026-03-25',
            status: 'SCHEDULED',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<RentalClientPage />);
    await waitFor(() => expect(screen.getByText('월 청구 관리')).toBeDefined());
    fireEvent.click(screen.getByText('월 청구 관리'));
    await waitFor(() => expect(screen.getByText('청구 일정')).toBeDefined());
    expect(screen.getByText(/2026-03-25/)).toBeDefined();
  });
});
