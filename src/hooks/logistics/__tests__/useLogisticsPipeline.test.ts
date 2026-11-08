// @vitest-environment jsdom
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { useLogisticsPipeline } from '../useLogisticsPipeline';
import { formatKrw } from '../pipelineMappers';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' },
    currentViewBranchId: null,
  }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn() }),
}));

describe('useLogisticsPipeline (v2)', () => {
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

  it('수주 4건 중 APPROVED·PARTIALLY_FULFILLED 2건, 발주 4건 중 ISSUED·PARTIALLY_RECEIVED 2건 추출 및 BigInt 금액 유지', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            { id: 'party-1', party_code: 'PT-1', legal_name: '고객사A' },
            { id: 'supplier-1', party_code: 'SP-1', legal_name: '공급사A' },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-orders')) {
        return jsonResponse({
          rows: [
            { id: 'so-1', document_no: 'SO-APP', status: 'APPROVED', party_id: 'party-1' },
            { id: 'so-2', document_no: 'SO-PART', status: 'PARTIALLY_FULFILLED', party_id: 'party-1' },
            { id: 'so-3', document_no: 'SO-DRAFT', status: 'DRAFT', party_id: 'party-1' },
            { id: 'so-4', document_no: 'SO-FUL', status: 'FULFILLED', party_id: 'party-1' },
          ],
        });
      }
      if (url.includes('/api/v2/r/purchase-orders')) {
        return jsonResponse({
          rows: [
            { id: 'po-1', document_no: 'PO-ISS', status: 'ISSUED', supplier_id: 'supplier-1', total_amount_krw: '1234567' },
            { id: 'po-2', document_no: 'PO-PART', status: 'PARTIALLY_RECEIVED', supplier_id: 'supplier-1', total_amount_krw: '500000' },
            { id: 'po-3', document_no: 'PO-DRAFT', status: 'DRAFT', supplier_id: 'supplier-1', total_amount_krw: '100000' },
            { id: 'po-4', document_no: 'PO-REC', status: 'RECEIVED', supplier_id: 'supplier-1', total_amount_krw: '200000' },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    const { result } = renderHook(() => useLogisticsPipeline());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.pendingShipments).toHaveLength(2);
    expect(result.current.pendingShipments.map((s) => s.order_no)).toEqual(['SO-APP', 'SO-PART']);
    // 품목 행이 없으면 remaining_qty 는 null
    expect(result.current.pendingShipments[0].remaining_qty).toBeNull();

    expect(result.current.pendingReceipts).toHaveLength(2);
    expect(result.current.pendingReceipts.map((r) => r.po_no)).toEqual(['PO-ISS', 'PO-PART']);
    expect(result.current.pendingReceipts[0].total_amount_krw).toBe('1234567');
    expect(formatKrw(result.current.pendingReceipts[0].total_amount_krw)).toBe('1,234,567');
    expect(result.current.error).toBeNull();
  });

  it('목록 요청이 실패하면 error 상태를 세우고 빈 목록을 성공처럼 보이지 않는다', async () => {
    fetchMock.mockImplementation(async () => {
      throw new Error('V2 API 네트워크 장애');
    });

    const { result } = renderHook(() => useLogisticsPipeline());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.error).toBe('V2 API 네트워크 장애');
    expect(result.current.pendingShipments).toHaveLength(0);
    expect(result.current.pendingReceipts).toHaveLength(0);
  });
});
