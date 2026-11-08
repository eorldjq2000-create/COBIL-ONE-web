// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import LocationManagerModal from '../locations/LocationManagerModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('LocationManagerModal UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  const warehouseId = '11111111-2222-4333-8444-555555555555';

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

  it('renders stock-locations list with listColumns and rejects phantom columns', async () => {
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
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{
            id: '22222222-3333-4444-8555-666666666666',
            row_version: 1,
            warehouse_id: warehouseId,
            code: 'LOC-01',
            name: '제1선반',
            location_type: 'INTERNAL',
            phantom_field: 'PHANTOM_LOC_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<LocationManagerModal isOpen={true} onClose={() => {}} warehouseId={warehouseId} warehouseName="중앙창고" />);

    await waitFor(() => {
      expect(screen.getByText('LOC-01')).toBeDefined();
    });
    expect(screen.getByText('제1선반')).toBeDefined();
    expect(screen.getAllByText('INTERNAL').length).toBeGreaterThan(1);
    expect(screen.queryByText('PHANTOM_LOC_COL')).toBeNull();
  });

  it('submits new stock-location with Idempotency-Key and payload', async () => {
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
      if (url.includes('/api/v2/r/stock-locations')) {
        if (method === 'POST') {
          capturedHeaders = new Headers(init?.headers);
          capturedBody = JSON.parse(String(init?.body));
          return jsonResponse({ id: '33333333-4444-4555-8666-777777777777', row_version: 1 });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<LocationManagerModal isOpen={true} onClose={() => {}} warehouseId={warehouseId} warehouseName="중앙창고" />);

    await waitFor(() => {
      const btn = screen.getByText('위치 추가') as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    fireEvent.change(screen.getByLabelText(/위치 코드/), { target: { value: 'LOC-NEW-01' } });
    fireEvent.change(screen.getByLabelText(/위치명/), { target: { value: '신규위치' } });
    fireEvent.change(screen.getByLabelText(/위치 유형/), { target: { value: 'INTERNAL' } });

    fireEvent.click(screen.getByText('위치 추가'));

    await waitFor(() => {
      expect(capturedBody).not.toBeNull();
    });

    expect(capturedHeaders?.get('Idempotency-Key')).toBeTruthy();
    expect(capturedBody.warehouse_id).toBe(warehouseId);
    expect(capturedBody.code).toBe('LOC-NEW-01');
    expect(capturedBody.name).toBe('신규위치');
    expect(capturedBody.location_type).toBe('INTERNAL');
  });
});
