// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, cleanup } from '@testing-library/react';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import { useApprovalWithdraw } from '@/hooks/approval/useApprovalWithdraw';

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
      member_id: 'user-approver-1',
      user_name: '김결재',
      company_code: 'COMP_A',
      company_id: mockCompanyId,
      role: 'admin',
    },
    activeCompanyId: mockCompanyId,
    me: { company_id: mockCompanyId },
  }),
}));

describe('의존성 보호: useApprovalWithdraw', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('(d) 같은 사용자 정보로 객체 참조만 바뀌어 다시 렌더되어도 콜백/의존성이 불필요하게 재생성되지 않는다', () => {
    const doc = {
      id: 'doc-1',
      requester_uid: 'user-1',
      status: 'PENDING',
      approval_line: [{ uid: 'user-2', status: 'PENDING' }],
    };

    const user1 = { uid: 'user-1', member_id: 'user-1', company_code: 'COMP_A', user_name: '사용자1' };
    const user2 = { uid: 'user-1', member_id: 'user-1', company_code: 'COMP_A', user_name: '사용자1' }; // 새로운 객체 참조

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
