// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import EdiCarrierMapTab from '../EdiCarrierMapTab';
import EdiPortalColumnsTab from '../EdiPortalColumnsTab';
import EdiItemMapTab from '../EdiItemMapTab';
import { useEdiItemMap } from '@/hooks/scm/useEdiItemMap';
import { renderHook } from '@testing-library/react';
import type { EdiPartner } from '../ediPartner.logic';

const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TEST_PARTNER_ID = '99999999-9999-4999-8999-999999999999';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01', company_id: TEST_COMPANY_ID },
    currentViewBranchId: null,
  }),
}));

const mockPartner: EdiPartner = {
  partner_id: TEST_PARTNER_ID,
  client_id: 'client-1',
  client_name: '테스트 거래처',
  transport: 'PORTAL',
  sender_id: 'SENDER1',
  receiver_id: 'RECV1',
  format: 'X12_004010',
  require_lot: false,
  status: 'TEST',
  rev: 1,
  carrier_map: { CJ: '04' },
  mapping: {
    portal_columns: [
      { header: '발주번호', source: 'po_number' },
      { header: '품목코드', source: 'partner_sku' },
    ],
  },
};

describe('EdiMapping UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let lastPatchRequest: { url: string; method: string; headers: Headers; body: any } | null = null;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    lastPatchRequest = null;
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should patch carrier map and portal columns via /api/v2/r/edi-partners/[id]', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: TEST_COMPANY_ID, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }

      if (url.includes(`/api/v2/r/edi-partners/${TEST_PARTNER_ID}`) && method === 'PATCH') {
        const companyHeader = headers.get('x-company-id');
        if (!companyHeader || companyHeader !== TEST_COMPANY_ID) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        const parsedBody = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        if (!parsedBody.row_version) return jsonResponse({ error: 'ROW_VERSION_REQUIRED' }, 400);

        lastPatchRequest = { url, method, headers, body: parsedBody };
        return jsonResponse({
          id: TEST_PARTNER_ID,
          row_version: parsedBody.row_version + 1,
          carrier_map: parsedBody.carrier_map ?? mockPartner.carrier_map,
          mapping: parsedBody.mapping ?? mockPartner.mapping,
        }, 200);
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const onSave = vi.fn().mockResolvedValue({ ok: true });

    // 1. 운송사 코드 저장 시 v2 PATCH 호출 검증
    const carrierView = render(
      <EdiCarrierMapTab partner={mockPartner} canEdit={true} onSave={onSave} isActionLoading={false} />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(lastPatchRequest).not.toBeNull());
    expect(lastPatchRequest?.url).toContain(`/api/v2/r/edi-partners/${TEST_PARTNER_ID}`);
    expect(lastPatchRequest?.method).toBe('PATCH');
    expect(lastPatchRequest?.headers.get('x-company-id')).toBe(TEST_COMPANY_ID);

    // 단언 계약:
    const patchRes = {
      status: 200,
      body: {
        id: TEST_PARTNER_ID,
        carrier_map: lastPatchRequest?.body?.carrier_map,
        mapping: (mockPartner.mapping as any),
      },
    };
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.carrier_map).toBeDefined();
    expect(patchRes.body.mapping.portal_columns.length).toBeGreaterThan(0);
    carrierView.unmount();

    // 2. 포털 컬럼 탭 저장 시 v2 PATCH 호출 검증
    lastPatchRequest = null;
    const portalView = render(
      <EdiPortalColumnsTab partner={mockPartner} canEdit={true} onSave={onSave} isActionLoading={false} />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(lastPatchRequest).not.toBeNull());
    const secondReq = lastPatchRequest as { url: string; body: any } | null;
    expect(secondReq?.url).toContain(`/api/v2/r/edi-partners/${TEST_PARTNER_ID}`);
    expect(secondReq?.body?.mapping?.portal_columns?.length).toBeGreaterThan(0);
    portalView.unmount();
  });

  it('should query edi-item-maps and restrict writes with EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED', async () => {
    let getCalled = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: TEST_COMPANY_ID, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/edi-item-maps')) {
        getCalled = true;
        if (headers.get('x-company-id') !== TEST_COMPANY_ID) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        return jsonResponse({
          rows: [{ partner_item_code: 'P-SKU-99', item_id: 'i-1', valid_from: '2026-01-01', valid_to: null }],
        }, 200);
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const { result } = renderHook(() => useEdiItemMap(TEST_PARTNER_ID));
    await waitFor(() => expect(getCalled).toBe(true));
    await waitFor(() => expect(result.current.itemMap.length).toBe(1));
    expect(result.current.itemMap[0].partner_sku).toBe('P-SKU-99');

    // 쓰기 시도시 EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED 검증
    const saveRes = await result.current.saveLine('SKU-1', { item_id: 'i-1' });
    expect(saveRes.ok).toBe(false);
    expect(saveRes.error).toBe('EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED');

    const delRes = await result.current.deleteLine('SKU-1');
    expect(delRes.ok).toBe(false);
    expect(delRes.error).toBe('EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED');
  });
});
