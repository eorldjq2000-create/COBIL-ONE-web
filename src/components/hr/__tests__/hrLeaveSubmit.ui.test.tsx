import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { branchId, companyId, employeeId, otherId, projectId, taskId } from './hrFixtures';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { HrLeaveFormModal } from '../HrLeaveFormModal';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const annual = { policy_id: projectId, allocated_hours: 120, adjusted_hours: 0, used_hours: 8, pending_hours: 0,
  balance_hours: 112, available_hours: 10, period_start: '2026-01-01', period_end: '2026-12-31' };
const view = (policies: unknown[]) => ({ employee_id: employeeId, as_of: '2026-11-21', today: '2026-11-21', mode: 'HIRE_DATE',
  hired_on: '2025-01-01', last_day: null, last_day_source: null, contract_expired: false, mismatch: false,
  holidays_unavailable: false, monthly: null, annual, grants: [], policies });
const POLICIES = [
  { id: projectId, code: 'ANNUAL', name: '기본 연차', accrual: 'STATUTORY_ANNUAL' },
  { id: otherId, code: 'FAMILY_EVENT', name: '경조 휴가', accrual: null },
  { id: taskId, code: 'UNEXCUSED_ABSENCE', name: '무단결근', accrual: null },
];

function api(opts: { policies?: unknown[]; submit?: number; code?: string } = {}) {
  const base = network().fetcher;
  const balance = vi.fn(async (_url: string) => Response.json(view(opts.policies ?? POLICIES)));
  const submit = vi.fn(async (_url: string, _init?: RequestInit) => (opts.submit ?? 201) < 400
    ? Response.json({ id: 'lr-1', status: 'SUBMITTED' }, { status: 201 })
    : Response.json({ error: { code: opts.code ?? 'LEAVE_UNITS_INVALID' } }, { status: opts.submit }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/hr/me/leave-balance') return balance(url.pathname + url.search);
    if (url.pathname === '/api/v2/hr/me/leave-requests') return submit(String(path), init);
    return base(path, init);
  }));
  return { balance, submit };
}
const open = (onSubmit = vi.fn(), onClose = vi.fn()) =>
  render(<HrLeaveFormModal isOpen onClose={onClose} onSubmit={onSubmit} />);
const pick = (start: string, end: string) => {
  fireEvent.change(screen.getByLabelText('휴가 종류'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: start } });
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: end } });
};
const hours = () => (screen.getByLabelText('사용 시간') as HTMLInputElement);

it('닫힌 창은 잔여·신청 경로를 부르지 않는다', async () => {
  const { balance, submit } = api();
  render(<HrLeaveFormModal isOpen={false} onClose={() => undefined} onSubmit={() => undefined} />);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(balance).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('종류는 잔여 응답의 policies, 법정은 남은 시간, 신청할 수 없는 종류(무단결근)는 뺀다, 첫 조회는 as_of 없음', async () => {
  const { balance } = api();
  open();
  expect(await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' })).toBeTruthy();
  expect(screen.getByRole('option', { name: '경조 휴가' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: /무단결근/ })).toBeNull();
  expect(balance.mock.calls[0][0]).toBe('/api/v2/hr/me/leave-balance');
});

it('날짜를 바꾸면 사용 시간을 다시 제안하고 시작일이 정해지면 그 날로 다시 조회한다', async () => {
  const { balance } = api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-27');
  expect(hours().value).toBe('40');
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-11-24' } });
  expect(hours().value).toBe('16');
  await waitFor(() => expect(balance.mock.calls.map(call => call[0])).toContain('/api/v2/hr/me/leave-balance?as_of=2026-11-23'));
  expect(hours().min).toBe('1');
  expect(hours().step).toBe('1');
});

it('주말만 고르면 사용 시간을 비우고 평일 없음 안내', async () => {
  api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-21', '2026-11-22');
  expect(hours().value).toBe('');
  expect(screen.getByText('고른 기간에 평일이 없습니다.')).toBeTruthy();
});

it('시작일을 종료일 뒤로 바꾸면 종료일을 시작일과 같게 맞춘다', async () => {
  api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-24');
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-11-26' } });
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('2026-11-26');
});

it('같은 날이면 반차·하루 버튼, 법정이면 안내·남는 시간(예상)·부족 경고', async () => {
  api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-23');
  expect(hours().value).toBe('8');
  fireEvent.click(screen.getByRole('button', { name: '반차 4시간' }));
  expect(hours().value).toBe('4');
  expect(screen.getByText('하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요.')).toBeTruthy();
  expect(screen.getByText('신청 후 남는 시간(예상) 6시간')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-11-24' } });
  expect(screen.getByText('남은 연차보다 많습니다')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '반차 4시간' })).toBeNull();
});

it('신청은 본인 경로로 키 4개를 한 번 보내고 토스트·onSubmit·닫기, 일반 행 쓰기는 0회', async () => {
  const { submit } = api();
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  open(onSubmit, onClose);
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-23');
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  const [url, init] = submit.mock.calls[0];
  expect(url).toBe('/api/v2/hr/me/leave-requests');
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({ leave_policy_id: projectId, starts_on: '2026-11-23', ends_on: '2026-11-23', units: '8' });
  const headers = new Headers(init?.headers);
  expect(headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  expect(headers.get('x-company-id')).toBe(companyId);
  expect(headers.get('x-branch-id')).toBe(branchId);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith('신청했습니다. 승인 전까지 제출 상태입니다.');
});

it('거부되면 code 문구를 창 위에 보이고 입력을 유지, 다시 누르면 같은 멱등 키', async () => {
  const { submit } = api({ submit: 400, code: 'LEAVE_UNITS_INVALID' });
  const onClose = vi.fn();
  open(vi.fn(), onClose);
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-23');
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  expect((await screen.findByRole('alert')).textContent).toBe('하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요.');
  expect(hours().value).toBe('8');
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  const key = (n: number) => new Headers(submit.mock.calls[n][1]?.headers).get('Idempotency-Key');
  expect(key(1)).toBe(key(0));
});

it('신청할 수 있는 종류가 없으면 안내하고 신청 버튼은 비활성', async () => {
  api({ policies: [POLICIES[2]] });
  open();
  expect(await screen.findByText('신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요.')).toBeTruthy();
  expect((screen.getByRole('button', { name: '신청' }) as HTMLButtonElement).disabled).toBe(true);
});
