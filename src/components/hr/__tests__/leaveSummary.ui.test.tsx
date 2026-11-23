import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { network } from './hrTestSupport';
import { employeeId, id, memberId, projectId } from './hrFixtures';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('../leave/LeaveBalanceCards', () => ({
  LeaveBalanceCards: (props: { view: { employee_id: string; as_of: string }; admin?: boolean }) =>
    <p>{`카드 ${props.view.employee_id} ${props.view.as_of} ${String(props.admin)}`}</p>,
}));

import LeaveSummaryCards from '../LeaveSummaryCards';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const bucket = (balance: number) => ({ policy_id: projectId, allocated_hours: 0, adjusted_hours: 0, used_hours: 0, pending_hours: 0,
  balance_hours: balance, available_hours: balance, period_start: '2026-01-01', period_end: '2026-12-31' });
const view = (asOf: string, mode = 'HIRE_DATE') => ({ employee_id: employeeId, as_of: asOf, today: '2026-11-21', mode, hired_on: '2025-01-01',
  last_day: null, last_day_source: null, contract_expired: false, mismatch: false, holidays_unavailable: false,
  monthly: bucket(8), annual: bucket(16), grants: [] });

function api(opts: { mode?: string; adjust?: number; code?: string } = {}) {
  const net = network();
  net.rows['leave-ledgers'] = [
    { ...net.rows['leave-ledgers'][0], event_date: '2026-11-01', units: '120.0000', event_type: 'ACCRUAL', reversal_of_id: null, reason: null },
    { ...net.rows['leave-ledgers'][0], id: '99999999-9999-4999-8999-999999999991', event_date: '2026-11-05', units: '-8.0000', event_type: 'USE', reversal_of_id: null, reason: null },
    { ...net.rows['leave-ledgers'][0], id: '99999999-9999-4999-8999-999999999992', event_date: '2026-11-06', units: '8.0000', event_type: 'USE', reversal_of_id: id, reason: null },
    { ...net.rows['leave-ledgers'][0], id: '99999999-9999-4999-8999-999999999993', event_date: '2026-11-07', units: '4.0000', event_type: 'ADJUST', reversal_of_id: null, reason: '포상' },
  ];
  const balance = vi.fn(async (url: string) => {
    const asOf = new URL(url, 'https://example.test').searchParams.get('as_of') ?? '2026-11-21';
    return Response.json(view(asOf, opts.mode));
  });
  const adjust = vi.fn(async (_url: string, _init?: RequestInit) => (opts.adjust ?? 201) < 400
    ? Response.json({ id: 'adj-1' }, { status: 201 })
    : Response.json({ error: { code: opts.code ?? 'LEAVE_ADJUST_SELF_FORBIDDEN' } }, { status: opts.adjust }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/hr/leave-balance') return balance(url.pathname + url.search);
    if (url.pathname === '/api/v2/hr/leave-adjustments') return adjust(url.pathname, init);
    return net.fetcher(path, init);
  }));
  return { net, balance, adjust };
}
const choose = async () => {
  await screen.findByRole('option', { name: '홍직원' });
  fireEvent.change(screen.getByLabelText('직원'), { target: { value: employeeId } });
  await screen.findByText(`카드 ${employeeId} 2026-11-21 true`);
};
const openAdjust = async () => {
  await choose();
  fireEvent.click(screen.getByRole('button', { name: '연차 조정' }));
  return screen.findByRole('dialog', { name: '연차 조정' });
};

it('직원을 고르기 전에는 잔여를 부르지 않고 안내, 고르면 관리자 카드와 원장 목록', async () => {
  const { balance } = api();
  render(<LeaveSummaryCards />);
  expect(await screen.findByText('직원을 선택하세요')).toBeTruthy();
  expect(balance).not.toHaveBeenCalled();
  expect((screen.getByRole('button', { name: '연차 조정' }) as HTMLButtonElement).disabled).toBe(true);
  await choose();
  expect(balance.mock.calls[0][0]).toBe(`/api/v2/hr/leave-balance?employee_id=${employeeId}`);
  const list = await screen.findByRole('list', { name: '휴가 원장' });
  const rows = within(list).getAllByRole('listitem').map(item => item.textContent);
  expect(rows).toEqual([
    '2026-11-01발생15일', '2026-11-05사용-1일', '2026-11-06사용 되돌림1일', '2026-11-07조정4시간포상',
  ]);
});

it('기준일을 바꾸면 그 날로 다시 조회한다', async () => {
  const { balance } = api();
  render(<LeaveSummaryCards />);
  await choose();
  fireEvent.change(screen.getByLabelText('기준일'), { target: { value: '2026-12-31' } });
  expect(await screen.findByText(`카드 ${employeeId} 2026-12-31 true`)).toBeTruthy();
  expect(balance.mock.calls.map(call => call[0])).toContain(`/api/v2/hr/leave-balance?employee_id=${employeeId}&as_of=2026-12-31`);
});

it('targetUid 가 오면 그 member 의 직원을 먼저 고른다', async () => {
  api();
  render(<LeaveSummaryCards targetUid={memberId} />);
  expect(await screen.findByText(`카드 ${employeeId} 2026-11-21 true`)).toBeTruthy();
});

it('연차 자동 계산이 꺼져(OFF) 있으면 연차 조정 버튼은 비활성', async () => {
  api({ mode: 'OFF' });
  render(<LeaveSummaryCards />);
  await choose();
  expect((screen.getByRole('button', { name: '연차 조정' }) as HTMLButtonElement).disabled).toBe(true);
});

it('조정 창: 종류 라디오·고지, 조정 후 예상, 저장은 숫자 hours 로 한 번 보내고 토스트·재조회', async () => {
  const { adjust, balance } = api();
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  expect(within(dialog).getByRole('group', { name: '종류' })).toBeTruthy();
  expect(within(dialog).getByText('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')).toBeTruthy();
  expect(within(dialog).getByText('저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요.')).toBeTruthy();
  expect((within(dialog).getByLabelText('날짜') as HTMLInputElement).value).toBe('2026-11-21');
  const save = within(dialog).getByRole('button', { name: '조정 저장' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '8' } });
  expect(await within(dialog).findByText('조정 후 남는 연차(예상) 3일')).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '  포상 휴가  ' } });
  const before = balance.mock.calls.length;
  fireEvent.click(save);
  await waitFor(() => expect(adjust).toHaveBeenCalledTimes(1));
  const init = adjust.mock.calls[0][1];
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({
    employee_id: employeeId, accrual: 'STATUTORY_ANNUAL', event_date: '2026-11-21', hours: 8, reason: '포상 휴가',
  });
  expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('조정했습니다.'));
  expect(screen.queryByRole('dialog', { name: '연차 조정' })).toBeNull();
  await waitFor(() => expect(balance.mock.calls.length).toBeGreaterThan(before));
});

it('월차를 고르면 월차 잔여로 예상, 음수가 되면 경고와 확인 체크를 해야 저장', async () => {
  api();
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  fireEvent.click(within(dialog).getByRole('radio', { name: '월차' }));
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '-16' } });
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '정정' } });
  expect(await within(dialog).findByText('조정 후 남는 연차(예상) -1일')).toBeTruthy();
  expect(within(dialog).getByText('조정 후 연차가 음수가 됩니다.')).toBeTruthy();
  const save = within(dialog).getByRole('button', { name: '조정 저장' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.click(within(dialog).getByLabelText('음수가 되는 것을 확인했습니다'));
  expect(save.disabled).toBe(false);
});

it('시간 0·소수·사유 공백이면 저장 비활성', async () => {
  api();
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  const save = within(dialog).getByRole('button', { name: '조정 저장' }) as HTMLButtonElement;
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '   ' } });
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '4' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '정정' } });
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '0' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '1.5' } });
  expect(save.disabled).toBe(true);
});

it('저장이 거부되면 창 안에 code 문구, 창 유지, 다시 누르면 같은 멱등 키', async () => {
  const { adjust } = api({ adjust: 403, code: 'LEAVE_ADJUST_SELF_FORBIDDEN' });
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '8' } });
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '포상' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '조정 저장' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe('본인 연차는 직접 조정할 수 없습니다. 다른 인사 담당에게 요청하세요.');
  fireEvent.click(within(dialog).getByRole('button', { name: '조정 저장' }));
  await waitFor(() => expect(adjust).toHaveBeenCalledTimes(2));
  const key = (n: number) => new Headers(adjust.mock.calls[n][1]?.headers).get('Idempotency-Key');
  expect(key(1)).toBe(key(0));
  expect(toast.success).not.toHaveBeenCalled();
});
