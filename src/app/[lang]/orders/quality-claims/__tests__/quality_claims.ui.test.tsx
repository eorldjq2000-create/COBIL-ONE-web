// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import QualityClaimsContent from '../components/QualityClaimsContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A', party_id: '11111111-1111-4111-8111-111111111111' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('Quality Claims UI (v2)', () => {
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

  it('should fetch claims from /api/v2/r/quality-claims and transition status on resolve', async () => {
    const claimId = '55555555-5555-4555-8555-555555555555';
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || (input as Request).method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers || (input as Request).headers);

      if (headers.get('x-company-id') !== 'COMP_A') {
        return jsonResponse({ error: 'UNAUTHORIZED_COMPANY' }, 403);
      }

      if (url.includes('/api/v2/r/quality-claims') && !url.includes('/transition') && method === 'GET') {
        return jsonResponse({
          rows: [
            {
              id: claimId,
              claim_no: 'CLM-2026-001',
              defect_description: '용접 부위 크랙 결함',
              status: 'RECEIVED',
              party_id: '11111111-1111-4111-8111-111111111111',
            },
          ],
        });
      }

      if (url.includes(`/api/v2/r/quality-claims/${claimId}/transition`) && method === 'POST') {
        return jsonResponse({
          id: claimId,
          status: 'RESOLVED',
        });
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<QualityClaimsContent />);

    // 클레임 데이터 로드 확인
    await waitFor(() => {
      expect(screen.getByText('CLM-2026-001')).toBeDefined();
      expect(screen.getByText('용접 부위 크랙 결함')).toBeDefined();
    });

    // 클레임 행 클릭하여 상세 모달 열기
    fireEvent.click(screen.getByText('CLM-2026-001'));

    await waitFor(() => {
      expect(screen.getByText('품질 하자 심사')).toBeDefined();
      expect(screen.getByText('품질 클레임 종결 및 보상 반영')).toBeDefined();
    });

    // 종결 버튼 클릭
    fireEvent.click(screen.getByText('품질 클레임 종결 및 보상 반영'));

    await waitFor(() => {
      const transitionCall = fetchMock.mock.calls.find(([callUrl]) =>
        String(callUrl).includes(`/api/v2/r/quality-claims/${claimId}/transition`)
      );
      expect(transitionCall).toBeDefined();
    });
  });

  it('submits a new claim via POST /api/v2/r/quality-claims', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || (input as Request).method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers || (input as Request).headers);

      if (headers.get('x-company-id') !== 'COMP_A') {
        return jsonResponse({ error: 'UNAUTHORIZED_COMPANY' }, 403);
      }

      if (url.includes('/api/v2/r/quality-claims') && method === 'GET') {
        return jsonResponse({ rows: [] });
      }

      if (url.includes('/api/v2/r/quality-claims') && method === 'POST') {
        return jsonResponse({
          id: 'new-claim-uuid-9999',
          claim_no: 'PO-2026-TEST',
          status: 'RECEIVED',
        }, 201);
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<QualityClaimsContent />);

    // 신규 클레임 접수 버튼 클릭
    fireEvent.click(screen.getByText('신규 클레임 접수'));

    await waitFor(() => {
      expect(screen.getByText('결함 자재 클레임 상신')).toBeDefined();
    });

    fireEvent.change(screen.getByPlaceholderText('예: PO-2026-001'), { target: { value: 'PO-2026-TEST' } });
    fireEvent.change(screen.getByPlaceholderText('예: 실리콘 마감링'), { target: { value: '알루미늄 프레임' } });
    fireEvent.change(screen.getByPlaceholderText('자재 크랙 결함 발생...'), { target: { value: '표면 스크래치 다수' } });

    fireEvent.click(screen.getByRole('button', { name: '클레임 제출' }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(([callUrl, callInit]) => {
        const m = (callInit?.method || 'GET').toUpperCase();
        return String(callUrl).includes('/api/v2/r/quality-claims') && m === 'POST';
      });
      expect(postCall).toBeDefined();
    });
  });
});
