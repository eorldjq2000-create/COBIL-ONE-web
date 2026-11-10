// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act, waitFor, cleanup } from '@testing-library/react';
import OrderApprovalsTab from '@/components/sales/OrderApprovalsTab';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import { useApprovalPolicy } from '@/hooks/useApprovalPolicy';
import { useApprovalWithdraw } from '@/hooks/approval/useApprovalWithdraw';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
    formatCurrency: (v: number) => `${v} 원`,
  }),
}));

const mockCompanyId = '11111111-1111-4111-8111-111111111111';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'user-approver-1',
      user_name: '김결재',
      company_code: 'COMP_A',
      company_id: mockCompanyId,
      role: 'admin',
    },
    activeCompanyId: mockCompanyId,
    me: { company_id: mockCompanyId },
  }),
}));

describe('PGR38-ID4 멱등키 및 의존성 보호 (idem_b4)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  describe('호출부 1: OrderApprovalsTab 멱등키 보장', () => {
    it('(a) 첫 호출이 실패한 뒤 다시 누르면 두 요청의 Idempotency-Key가 같고, (b) 성공 후 새 요청은 키가 다르며, (c) 비어있지 않다', async () => {
      const capturedKeys: string[] = [];
      let shouldFail = true;

      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.includes('/api/v2/sales-orders/so-1/confirm') && method === 'POST') {
          const key = headers.get('Idempotency-Key') || '';
          capturedKeys.push(key);

          if (shouldFail) {
            return jsonResponse({ error: 'DATABASE_LOCKED' }, 500);
          }
          return jsonResponse({ ok: true, id: 'so-1', status: 'CONFIRMED' });
        }

        return jsonResponse({ ok: true });
      });

      const orders = [
        {
          id: 'so-1',
          status: 'PENDING',
          item_name: '테스트 자재',
          quantity: 5,
        },
      ];

      render(
        <OrderApprovalsTab
          inventoryOrders={orders}
          canApproveOrders={true}
          company_code="COMP_A"
          loadSalesOrders={vi.fn()}
          salesOrders={[]}
        />
      );

      const approveButton = screen.getByRole('button', { name: /승인/i });

      // 1회차 클릭 (실패)
      shouldFail = true;
      await act(async () => {
        fireEvent.click(approveButton);
      });

      expect(capturedKeys.length).toBeGreaterThanOrEqual(1);
      const firstKey = capturedKeys[0];

      // (c) 키 값이 비어 있지 않다
      expect(firstKey).toBeTruthy();

      // 2회차 재시도 클릭 (실패 후 동일 파라미터 재시도)
      await act(async () => {
        fireEvent.click(approveButton);
      });

      expect(capturedKeys.length).toBeGreaterThanOrEqual(2);
      const retryKey = capturedKeys[capturedKeys.length - 1];

      // (a) 첫 호출 실패 후 재시도시 같은 Idempotency-Key 사용
      expect(retryKey).toBe(firstKey);

      // 3회차 클릭 (성공)
      shouldFail = false;
      await act(async () => {
        fireEvent.click(approveButton);
      });

      // 4회차 새 작업 (성공 후 다음 호출)
      await act(async () => {
        fireEvent.click(approveButton);
      });

      const newKey = capturedKeys[capturedKeys.length - 1];

      // (b) 성공 후 새 작업은 다른 키를 생성
      expect(newKey).not.toBe(firstKey);
    });
  });

  describe('호출부 2: useApprovalPolicy 멱등키 보장', () => {
    it('(a) 첫 호출이 실패한 뒤 다시 실행하면 두 요청의 Idempotency-Key가 같고, (b) 성공 후 다른 키 사용, (c) 비어있지 않다', async () => {
      const capturedKeys: string[] = [];
      let shouldFail = true;

      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url === '/api/v2/operations/settings') {
          if (method === 'GET') {
            return jsonResponse({ settings: [] });
          }
          if (method === 'POST') {
            const key = headers.get('Idempotency-Key') || '';
            capturedKeys.push(key);

            if (shouldFail) {
              return jsonResponse({ error: 'SERVER_ERROR' }, 500);
            }
            return jsonResponse({ setting: { setting_key: 'approval_policy', value: {} } });
          }
        }

        return jsonResponse({ ok: true });
      });

      const { result } = renderHook(() => useApprovalPolicy());
      await waitFor(() => expect(result.current.loading).toBe(false));

      // 1회차 호출 (실패)
      shouldFail = true;
      await act(async () => {
        await result.current.updatePolicy({ thresholdAmount: 3000000 });
      });

      expect(capturedKeys.length).toBeGreaterThanOrEqual(1);
      const firstKey = capturedKeys[0];
      // (c) 키 값이 비어 있지 않다
      expect(firstKey).toBeTruthy();

      // 2회차 재시도 (동일 내용 재시도)
      await act(async () => {
        await result.current.updatePolicy({ thresholdAmount: 3000000 });
      });

      expect(capturedKeys.length).toBeGreaterThanOrEqual(2);
      const retryKey = capturedKeys[capturedKeys.length - 1];
      // (a) 첫 호출 실패 후 재시도시 같은 Idempotency-Key 사용
      expect(retryKey).toBe(firstKey);

      // 3회차 성공
      shouldFail = false;
      await act(async () => {
        await result.current.updatePolicy({ thresholdAmount: 3000000 });
      });

      // 4회차 성공 후 새 호출
      await act(async () => {
        await result.current.updatePolicy({ thresholdAmount: 4000000 });
      });

      const nextKey = capturedKeys[capturedKeys.length - 1];
      // (b) 성공 후 새 작업은 다른 키 생성
      expect(nextKey).not.toBe(firstKey);
    });
  });

  describe('의존성 보호: useApprovalWithdraw', () => {
    it('(d) 같은 사용자 정보로 객체 참조만 바뀌어 다시 렌더되어도 콜백/의존성이 불필요하게 재생성되지 않는다', () => {
      const doc = {
        id: 'doc-1',
        requester_uid: 'user-1',
        status: 'PENDING',
        approval_line: [{ uid: 'user-2', status: 'PENDING' }],
      };

      const user1 = { uid: 'user-1', company_code: 'COMP_A', user_name: '사용자1' };
      const user2 = { uid: 'user-1', company_code: 'COMP_A', user_name: '사용자1' }; // 새로운 객체 참조

      const { result, rerender } = renderHook(
        ({ u }) => useApprovalWithdraw(doc, u),
        { initialProps: { u: user1 } }
      );

      const firstCallback = result.current.onWithdraw;

      // 같은 내용의 새로운 appUser 객체 참조로 리렌더
      rerender({ u: user2 });

      const secondCallback = result.current.onWithdraw;

      // (d) 의존성 안정화: appUser 객체 참조가 바뀌어도 불필요하게 콜백이 재생성되지 않아야 한다
      expect(secondCallback).toBe(firstCallback);
    });

    it('(d) ApprovalFormModal: appUser 객체 참조가 바뀌어도 입력 중인 기안 제목이 초기화되지 않는다', async () => {
      const user1 = { uid: 'user-1', user_name: '김기안', company_code: 'COMP_A' };
      const user2 = { uid: 'user-1', user_name: '김기안', company_code: 'COMP_A' };

      const { rerender } = render(
        <ApprovalFormModal
          isOpen={true}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
          appUser={user1}
        />
      );

      const titleInput = screen.getByLabelText(/기안 제목/i) as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: '중요 보고서 기안' } });
      expect(titleInput.value).toBe('중요 보고서 기안');

      // 동일한 사용자 정보지만 새로운 객체 참조로 리렌더
      rerender(
        <ApprovalFormModal
          isOpen={true}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
          appUser={user2}
        />
      );

      expect(titleInput.value).toBe('중요 보고서 기안');
    });
  });
});
