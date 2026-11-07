// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { SubcontractDashboard } from '@/components/production/subcontract/SubcontractDashboard';
import { SubcontractIssueModal } from '@/components/production/subcontract/SubcontractIssueModal';
import { SubcontractReceiveModal } from '@/components/production/subcontract/SubcontractReceiveModal';
import { SubcontractSettleModal } from '@/components/production/subcontract/SubcontractSettleModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { company_code: 'COMP_DEMO' } }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe('Subcontract UI tests (PGR9-K3)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders subcontract orders using listColumns, maps parties.legal_name, and validates create order POST', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/r/subcontract-orders') && init?.method === 'POST') {
        return jsonResponse({ id: 'sco-new', document_no: 'SCO-2026-0002' }, 201);
      }
      if (url.includes('/api/v2/r/subcontract-orders')) {
        return jsonResponse({
          rows: [
            {
              id: 'sco-1',
              document_no: 'SCO-2026-0001',
              subcontractor_id: 'sub-p-1',
              order_date: '2026-11-05',
              status: 'DRAFT',
              ghost_subcontract_prop: 'GHOST_SUBCONTRACT_VAL',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            {
              id: 'sub-p-1',
              party_code: 'PT-001',
              legal_name: '동아열처리',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });

    render(<SubcontractDashboard />);

    // 1. 목록 렌더링 검증 (document_no 및 legal_name 매핑 확인)
    await waitFor(() => {
      expect(screen.getByText('SCO-2026-0001')).toBeDefined();
      expect(screen.getByText('동아열처리')).toBeDefined();
    });

    // 2. 자원에 없는 임의 필드 비노출 검증 (지어낸 필드 방지)
    expect(screen.queryByText('GHOST_SUBCONTRACT_VAL')).toBeNull();

    // 3. 외주 발주 등록 모달 오픈
    const openBtn = screen.getByRole('button', { name: /외주 발주 등록/ });
    fireEvent.click(openBtn);

    await waitFor(() => {
      expect(screen.getByText('신규 외주 발주 등록')).toBeDefined();
    });

    // 외주처 미선택 상태에서는 제출 버튼 disabled 확인
    const select = screen.getByLabelText('외주처') as HTMLSelectElement;
    expect(select.value).toBe('');

    const initialSubmitBtns = screen.getAllByRole('button', { name: /외주 발주 등록/ });
    const modalSubmitBtn = initialSubmitBtns[initialSubmitBtns.length - 1];
    expect(modalSubmitBtn.hasAttribute('disabled')).toBe(true);

    // 외주처 선택 (법인명: 동아열처리)
    fireEvent.change(select, { target: { value: 'sub-p-1' } });
    expect(modalSubmitBtn.hasAttribute('disabled')).toBe(false);

    fireEvent.click(modalSubmitBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        (c) => String(c[0]).includes('/api/v2/r/subcontract-orders') && c[1]?.method === 'POST'
      );
      expect(postCall).toBeDefined();
      const body = JSON.parse(String(postCall?.[1]?.body));
      expect(body.subcontractor_id).toBe('sub-p-1');
      expect(body.order_date).toBeTruthy();
      expect(body.stock_movement_id).toBeUndefined(); // 가짜 UUID 없음

      const headers = new Headers(postCall?.[1]?.headers);
      expect(headers.get('idempotency-key')).toBeTruthy();
    });
  });

  it('verifies that readOnly resource modals (issue, receive, settle) have disabled action buttons and do not call server', () => {
    const mockOrder = {
      id: 'sco-1',
      document_no: 'SCO-2026-0001',
      subcontractor_id: 'sub-p-1',
      subcontractor_name: '동아열처리',
      order_date: '2026-11-05',
      status: 'DRAFT' as const,
    };

    const { rerender } = render(
      <SubcontractIssueModal isOpen={true} order={mockOrder} onClose={vi.fn()} />
    );
    expect(screen.getByText(/사급 자재 출고 기능 준비 중/)).toBeDefined();
    expect(screen.getByRole('button', { name: /출고 처리 \(준비 중\)/ }).hasAttribute('disabled')).toBe(true);

    rerender(
      <SubcontractReceiveModal isOpen={true} order={mockOrder} onClose={vi.fn()} />
    );
    expect(screen.getByText(/가공품 입고 기능 준비 중/)).toBeDefined();
    expect(screen.getByRole('button', { name: /입고 확인 \(준비 중\)/ }).hasAttribute('disabled')).toBe(true);

    rerender(
      <SubcontractSettleModal isOpen={true} order={mockOrder} onClose={vi.fn()} />
    );
    expect(screen.getByText(/외주 정산 기능 준비 중/)).toBeDefined();
    expect(screen.getByRole('button', { name: /정산 확정 \(준비 중\)/ }).hasAttribute('disabled')).toBe(true);

    // readOnly 모달 렌더 시 POST 호출이 발생하지 않음 확인
    expect(fetchMock.mock.calls.length).toBe(0);
  });
});
