// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const submitDoc = vi.hoisted(() => vi.fn());
const formData = vi.hoisted(() => ({
  availableStaff: [], selectedApproverIds: [], setSelectedApproverIds: vi.fn(),
  handleApproverSelect: vi.fn(), handleRemoveApprover: vi.fn(), idempotencyKey: 'idem-1',
}));

vi.mock('sonner', () => ({ toast }));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (value: string) => value, formatCurrency: (value: number) => `${value} 원` }),
}));
vi.mock('@/components/approval/approval-form/useApprovalFormData', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useApprovalFormData: () => formData,
}));
vi.mock('@/hooks/approval-dashboard/approvalActions', () => ({ createApprovalDocAction: submitDoc }));
vi.mock('@/components/hr/HrLeaveFormModal', () => ({
  HrLeaveFormModal: (props: { isOpen: boolean; mode?: string; onClose: () => void; onSubmit: (data: unknown) => void }) => (
    <div role="dialog" aria-label="휴가 신청 대역">
      <span>{'mode:' + String(props.mode ?? 'none')}</span>
      <button type="button" onClick={() => { props.onSubmit({}); props.onClose(); }}>대역 신청 완료</button>
      <button type="button" onClick={props.onClose}>대역 닫기</button>
    </div>
  ),
}));

import ApprovalFormModal from '@/components/approval/ApprovalFormModal';

const appUser = { uid: 'user_123', company_code: 'COMP_001', user_name: '홍길동', branch: '본사', role: 'member', rank: '대리' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'INVALID_REQUEST' }, { status: 400 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const pickLeave = () => fireEvent.change(screen.getByLabelText('결재 문서 양식 *'), { target: { value: '휴가신청서' } });

it('휴가신청서를 고르면 결재 엔진 대신 PG 본인 신청 모달(mode 속성 없음)을 연다', () => {
  render(<ApprovalFormModal isOpen onClose={vi.fn()} appUser={appUser} />);
  pickLeave();
  expect(screen.getByRole('dialog', { name: '휴가 신청 대역' })).toBeTruthy();
  expect(screen.getByText('mode:none')).toBeTruthy();
  expect(screen.queryByRole('form', { name: 'approval-form' })).toBeNull();
  expect(submitDoc).not.toHaveBeenCalled();
});

it('휴가 신청을 마치면 성공 알림 한 번과 결재 모달 닫기 한 번', () => {
  const onClose = vi.fn();
  render(<ApprovalFormModal isOpen onClose={onClose} appUser={appUser} />);
  pickLeave();
  fireEvent.click(screen.getByRole('button', { name: '대역 신청 완료' }));
  expect(toast.success).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith('휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(submitDoc).not.toHaveBeenCalled();
});

it('휴가 모달만 닫으면 결재 작성으로 돌아오고 양식은 기안서, 결재 모달은 닫지 않는다', () => {
  const onClose = vi.fn();
  render(<ApprovalFormModal isOpen onClose={onClose} appUser={appUser} />);
  pickLeave();
  fireEvent.click(screen.getByRole('button', { name: '대역 닫기' }));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('form', { name: 'approval-form' })).toBeTruthy();
  expect((screen.getByLabelText('결재 문서 양식 *') as HTMLSelectElement).value).toBe('기안서');
});

it('휴가 아닌 양식은 예전 결재 작성 화면 그대로', () => {
  render(<ApprovalFormModal isOpen onClose={vi.fn()} appUser={appUser} />);
  expect(screen.getByRole('form', { name: 'approval-form' })).toBeTruthy();
  expect(screen.queryByRole('dialog', { name: '휴가 신청 대역' })).toBeNull();
});
