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
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({ rows: [{ id: 'item-1', code: 'IT-001', name: '열처리 품목' }], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/subcontract-order-lines') && init?.method === 'POST') {
        return jsonResponse({ id: 'scol-1' }, 201);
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

    // 외주처 선택 (법인명: 동아열처리) 및 외주 품목 선택
    fireEvent.change(select, { target: { value: 'sub-p-1' } });
    fireEvent.change(screen.getByLabelText('외주 품목'), { target: { value: 'item-1' } });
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

  it('외주 모달 3종(출고, 입고, 정산)은 준비 중 안내 대신 실제 폼을 렌더하고 취소 시 onClose를 호출하며 단순 렌더 시 서버를 호출하지 않는다', () => {
    const mockOrder = {
      id: 'sco-1',
      document_no: 'SCO-2026-0001',
      subcontractor_id: 'sub-p-1',
      subcontractor_name: '동아열처리',
      order_date: '2026-11-05',
      status: 'DRAFT' as const,
    };

    // 1. SubcontractIssueModal 검증
    const onCloseIssue = vi.fn();
    const { unmount: unmountIssue } = render(
      <SubcontractIssueModal isOpen={true} order={mockOrder} onClose={onCloseIssue} />
    );
    // (a) '준비 중' 문구가 없다
    expect(screen.queryByText(/준비 중/)).toBeNull();
    // (b) 제목과 입력 필드가 보인다
    expect(screen.getByText('사급 자재 출고')).toBeDefined();
    expect(screen.getByLabelText('출고일자')).toBeDefined();
    expect(screen.getByLabelText('출고수량')).toBeDefined();
    expect(screen.getByRole('button', { name: '출고 처리' })).toBeDefined();
    // (c) 취소 클릭 시 onClose 정확히 1회
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCloseIssue).toHaveBeenCalledTimes(1);
    unmountIssue();

    // 2. SubcontractReceiveModal 검증
    const onCloseReceive = vi.fn();
    const { unmount: unmountReceive } = render(
      <SubcontractReceiveModal isOpen={true} order={mockOrder} onClose={onCloseReceive} />
    );
    // (a) '준비 중' 문구가 없다
    expect(screen.queryByText(/준비 중/)).toBeNull();
    // (b) 제목과 입력 필드가 보인다
    expect(screen.getByText('가공품 입고')).toBeDefined();
    expect(screen.getByLabelText('입고일자')).toBeDefined();
    expect(screen.getByLabelText('입고수량')).toBeDefined();
    expect(screen.getByRole('button', { name: '입고 확인' })).toBeDefined();
    // (c) 취소 클릭 시 onClose 정확히 1회
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCloseReceive).toHaveBeenCalledTimes(1);
    unmountReceive();

    // 3. SubcontractSettleModal 검증
    const onCloseSettle = vi.fn();
    const { unmount: unmountSettle } = render(
      <SubcontractSettleModal isOpen={true} order={mockOrder} onClose={onCloseSettle} />
    );
    // (a) '준비 중' 문구가 없다
    expect(screen.queryByText(/준비 중/)).toBeNull();
    // (b) 제목과 입력 필드가 보인다
    expect(screen.getByText('외주 가공비 정산')).toBeDefined();
    expect(screen.getByLabelText('정산일자')).toBeDefined();
    expect(screen.getByRole('button', { name: '정산 확정' })).toBeDefined();
    // (c) 취소 클릭 시 onClose 정확히 1회
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCloseSettle).toHaveBeenCalledTimes(1);
    unmountSettle();

    // (d) 렌더만으로는 서버 호출이 없다 (fetchMock 호출 0회)
    expect(fetchMock.mock.calls.length).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });
});
