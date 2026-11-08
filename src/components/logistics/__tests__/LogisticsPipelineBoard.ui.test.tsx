// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import LogisticsPipelineBoard from '../LogisticsPipelineBoard';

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

describe('LogisticsPipelineBoard UI (v2)', () => {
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

  it('출고 대기 2건과 입고 대기 2건을 렌더링하고 BigInt 포맷 금액을 표시한다', async () => {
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

    render(<LogisticsPipelineBoard />);

    await waitFor(() => {
      expect(screen.getByText(/SO-APP/)).toBeDefined();
      expect(screen.getByText(/SO-PART/)).toBeDefined();
      expect(screen.getByText(/PO-ISS/)).toBeDefined();
      expect(screen.getByText(/PO-PART/)).toBeDefined();
    });

    expect(screen.queryByText('SO-DRAFT')).toBeNull();
    expect(screen.queryByText('SO-FUL')).toBeNull();
    expect(screen.queryByText('PO-DRAFT')).toBeNull();
    expect(screen.queryByText('PO-REC')).toBeNull();

    // total_amount_krw "1234567" formatted with BigInt
    expect(screen.getByText(/1,234,567/)).toBeDefined();

    // Remaining qty is "준비 중" when line items are missing
    expect(screen.getAllByText(/준비 중/).length).toBeGreaterThan(0);
  });

  it('목록 요청이 실패하면 오류 화면을 보여주고 빈 목록을 성공처럼 보이지 않는다', async () => {
    fetchMock.mockImplementation(async () => {
      throw new Error('V2 API 네트워크 장애');
    });

    render(<LogisticsPipelineBoard />);

    await waitFor(() => {
      expect(screen.getByText(/물류 파이프라인 데이터를 불러오는 중 오류가 발생했습니다/)).toBeDefined();
    });

    expect(screen.queryByText('출하 대기 중인 주문이 없습니다.')).toBeNull();
    expect(screen.queryByText('검수 대기 중인 물품이 없습니다.')).toBeNull();
  });
});
