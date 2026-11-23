import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { network } from './hrTestSupport';
import { id } from './hrFixtures';

const ui = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, manage: false }));
vi.mock('sonner', () => ({ toast: ui.toast }));
vi.mock('@/utils/permissions/clientPermissions', async (original) => ({
  ...(await original<typeof import('@/utils/permissions/clientPermissions')>()), canManageHr: () => ui.manage,
}));
vi.mock('../LeaveSummaryCards', () => ({ default: () => <p>직원별 목</p> }));
vi.mock('../LeavePolicyPanel', () => ({ LeavePolicyPanel: () => <p>설정 목</p> }));

import { HrLeaveTab } from '../HrLeaveTab';

afterEach(() => { cleanup(); vi.clearAllMocks(); ui.manage = false; });
const props = {
  leaves: [], leaveMonth: '2026-11', setLeaveMonth: () => undefined, branchFilter: '',
  setBranchFilter: () => undefined, uniqueBranches: [], visibleBranches: [],
  effectiveBranchFilter: null, expandedBranches: {}, toggleBranch: () => undefined, isDirectorOrAbove: true,
};
const gets = (api: ReturnType<typeof network>, path: string) =>
  api.fetcher.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === 'GET' && String(url).startsWith(path)).length;

it('행은 직원·종류 이름·기간·일시간·관리자 상태 라벨을 보이고 원 값은 보이지 않는다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'SUBMITTED';
  render(<HrLeaveTab {...props} />);
  const row = (await screen.findByText('홍직원')).closest('li') as HTMLElement;
  for (const text of ['기본 연차', '2026-11-08 ~ 2026-11-08', '1시간', '제출']) expect(within(row).getByText(text)).toBeTruthy();
  expect(within(row).queryByText(/SUBMITTED|단위/)).toBeNull();
});

it('월 거름은 그 달에 걸친 휴가를 보이고 다른 달만 걸친 휴가는 뺀다', async () => {
  const api = network();
  const base = api.rows['leave-requests'][0];
  api.rows['leave-requests'] = [
    { ...base, id: '99999999-9999-4999-8999-999999999991', document_no: 'LR-A', starts_on: '2026-10-30', ends_on: '2026-11-02', status: 'SUBMITTED' },
    { ...base, id: '99999999-9999-4999-8999-999999999992', document_no: 'LR-B', starts_on: '2026-12-01', ends_on: '2026-12-01', status: 'SUBMITTED' },
  ];
  render(<HrLeaveTab {...props} />);
  expect(await screen.findByText('2026-10-30 ~ 2026-11-02')).toBeTruthy();
  expect(screen.queryByText('2026-12-01 ~ 2026-12-01')).toBeNull();
});

it('이 달 신청이 없으면 빈 안내', async () => {
  const api = network();
  api.rows['leave-requests'][0].starts_on = '2026-09-01';
  api.rows['leave-requests'][0].ends_on = '2026-09-01';
  render(<HrLeaveTab {...props} />);
  expect(await screen.findByText('이 달의 휴가 신청이 없습니다.')).toBeTruthy();
});

it('승인 성공은 토스트, 승인 권한 없음(isDirectorOrAbove false)이면 승인·반려·승인 취소 버튼이 없다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'SUBMITTED';
  const { unmount } = render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('승인했습니다.'));
  unmount();
  network().rows['leave-requests'][0].status = 'SUBMITTED';
  render(<HrLeaveTab {...props} isDirectorOrAbove={false} />);
  await screen.findByText('홍직원');
  expect(screen.queryByRole('button', { name: '승인' })).toBeNull();
  expect(screen.queryByRole('button', { name: '반려' })).toBeNull();
});

it('전이 실패는 목록 위 한 곳에 직원 이름과 code 문구를 보이고 목록을 다시 읽는다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'SUBMITTED';
  api.fail.resource = 'leave-requests'; api.fail.writesOnly = true; api.fail.status = 403;
  render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('홍직원: 권한이 없습니다.');
  await waitFor(() => expect(gets(api, '/api/v2/r/leave-requests')).toBeGreaterThanOrEqual(2));
  expect(ui.toast.success).not.toHaveBeenCalled();
});

it('승인 행의 승인 취소는 사유 창을 열고 사유를 범용 cancel 에 한 번 보낸다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'APPROVED';
  render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인 취소' }));
  const dialog = await screen.findByRole('dialog', { name: '승인 취소' });
  expect(within(dialog).getByText('취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다.')).toBeTruthy();
  const send = within(dialog).getByRole('button', { name: '승인 취소' }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('승인 취소 사유'), { target: { value: '  중복 신청  ' } });
  expect(within(dialog).getByText('5/500')).toBeTruthy();
  fireEvent.click(send);
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/leave-requests/' + id + '/cancel', { reason: '중복 신청' });
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('승인을 취소했습니다.'));
  expect(screen.queryByRole('dialog', { name: '승인 취소' })).toBeNull();
});

it('승인 취소 실패는 창 안 문구로 보이고 창은 남는다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'APPROVED';
  api.fail.resource = 'leave-requests'; api.fail.writesOnly = true; api.fail.status = 403;
  render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인 취소' }));
  const dialog = await screen.findByRole('dialog', { name: '승인 취소' });
  fireEvent.change(within(dialog).getByLabelText('승인 취소 사유'), { target: { value: '중복' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '승인 취소' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe('권한이 없습니다.');
  expect(screen.getByRole('dialog', { name: '승인 취소' })).toBeTruthy();
});

it('보조 탭: 기본은 신청 처리, 직원별 연차로 바꾸면 직원별 화면, 연차 설정은 canManageHr 일 때만', async () => {
  network();
  const { unmount } = render(<HrLeaveTab {...props} />);
  expect(screen.getByRole('tab', { name: '신청 처리' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.queryByRole('tab', { name: '연차 설정' })).toBeNull();
  expect(screen.queryByText('직원별 목')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: '직원별 연차' }));
  expect(screen.getByText('직원별 목')).toBeTruthy();
  unmount();
  ui.manage = true;
  network();
  render(<HrLeaveTab {...props} />);
  fireEvent.click(screen.getByRole('tab', { name: '연차 설정' }));
  expect(screen.getByText('설정 목')).toBeTruthy();
});
