import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';

const ui = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, confirm: vi.fn(async () => true) }));
vi.mock('sonner', () => ({ toast: ui.toast }));
vi.mock('@/components/common/confirm/useConfirm', () => ({ useConfirm: () => ui.confirm, default: () => ui.confirm }));

import { LeavePolicyPanel } from '../LeavePolicyPanel';

afterEach(() => { cleanup(); vi.clearAllMocks(); ui.confirm.mockImplementation(async () => true); });

const settings = (over: Record<string, unknown> = {}) => ({ mode: 'OFF', attendance_basis: 'EXCEPTION', basis_history: [],
  policies: { annual: null, monthly: null }, started_on: null, locked: false, route_actor_member_id: null, ...over });

function api(opts: { get?: Record<string, unknown>; getStatus?: number; put?: Record<string, unknown>; putStatus?: number; code?: string } = {}) {
  const net = network();
  const get = vi.fn(async () => (opts.getStatus ?? 200) < 400 ? Response.json(settings(opts.get))
    : Response.json({ error: { code: 'FORBIDDEN' } }, { status: opts.getStatus }));
  const put = vi.fn(async (_init?: RequestInit) => (opts.putStatus ?? 200) < 400 ? Response.json(settings(opts.put))
    : Response.json({ error: { code: opts.code ?? 'LEAVE_MODE_LOCKED' } }, { status: opts.putStatus }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/hr/leave-accrual/settings') return (init?.method ?? 'GET') === 'PUT' ? put(init) : get();
    return net.fetcher(path, init);
  }));
  return { get, put };
}
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;

it('설정을 읽어 방식·출근 기준 라디오, 시작일, 고지를 보이고 바뀐 것이 없으면 저장 비활성', async () => {
  api();
  render(<LeavePolicyPanel />);
  expect(await screen.findByRole('group', { name: '연차 계산 방식' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '출근 기준' })).toBeTruthy();
  expect(radio('끔').checked).toBe(true);
  expect(radio('예외 기록 기준').checked).toBe(true);
  expect(screen.getByText('아직 켜지 않음')).toBeTruthy();
  expect(screen.getByText('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')).toBeTruthy();
  expect(screen.getByText('저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다.')).toBeTruthy();
  expect(save().disabled).toBe(true);
  expect(await screen.findByText(/기본 연차/)).toBeTruthy();
});

it('켜면 확인을 묻고, 확인하면 PUT {mode, attendance_basis} 한 번 → 응답으로 갱신·토스트', async () => {
  const { put } = api({ put: { mode: 'HIRE_DATE', started_on: '2026-11-21' } });
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('입사일 기준'));
  expect(save().disabled).toBe(false);
  fireEvent.click(save());
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  expect(ui.confirm).toHaveBeenCalledWith(expect.objectContaining({
    message: '켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요?' }));
  const init = put.mock.calls[0][0];
  expect(JSON.parse(String(init?.body))).toEqual({ mode: 'HIRE_DATE', attendance_basis: 'EXCEPTION' });
  expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('저장했습니다.'));
  expect(screen.getByText('2026-11-21')).toBeTruthy();
  expect(save().disabled).toBe(true);
});

it('확인을 거절하면 보내지 않는다', async () => {
  ui.confirm.mockImplementation(async () => false);
  const { put } = api();
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('1월 1일 기준'));
  fireEvent.click(save());
  await waitFor(() => expect(ui.confirm).toHaveBeenCalledTimes(1));
  expect(put).not.toHaveBeenCalled();
});

it('출근 기준만 바꾸면 확인 없이 저장한다', async () => {
  const { put } = api({ get: { mode: 'HIRE_DATE', started_on: '2026-01-01' }, put: { mode: 'HIRE_DATE', attendance_basis: 'PUNCH', started_on: '2026-01-01' } });
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('출퇴근 기록 기준'));
  fireEvent.click(save());
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  expect(ui.confirm).not.toHaveBeenCalled();
  expect(JSON.parse(String(put.mock.calls[0][0]?.body))).toEqual({ mode: 'HIRE_DATE', attendance_basis: 'PUNCH' });
});

it('잠겨 있으면 방식 라디오 비활성과 띠, 출근 기준은 바꿀 수 있다', async () => {
  api({ get: { mode: 'HIRE_DATE', started_on: '2026-01-01', locked: true } });
  render(<LeavePolicyPanel />);
  expect(await screen.findByText('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.')).toBeTruthy();
  for (const name of ['끔', '입사일 기준', '1월 1일 기준']) expect(radio(name).disabled).toBe(true);
  expect(radio('출퇴근 기록 기준').disabled).toBe(false);
});

it('저장이 거부되면 code 문구를 보이고 토스트는 없다', async () => {
  api({ putStatus: 409, code: 'LEAVE_MODE_LOCKED' });
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('입사일 기준'));
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toBe('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.');
  expect(ui.toast.success).not.toHaveBeenCalled();
});

it('설정 읽기가 403 이면 권한 문구만 보이고 라디오는 숨기며 정책 목록은 유지', async () => {
  api({ getStatus: 403 });
  render(<LeavePolicyPanel />);
  expect((await screen.findByRole('alert')).textContent).toBe('권한이 없습니다.');
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
  expect(await screen.findByText(/기본 연차/)).toBeTruthy();
});
