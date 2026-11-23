import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const companyId = '11111111-1111-4111-8111-111111111111';
const branchId = '22222222-2222-4222-8222-222222222222';
const employeeId = '44444444-4444-4444-8444-444444444444';
const policyId = '55555555-5555-4555-8555-555555555555';
const reqSubmitted = '66666666-6666-4666-8666-666666666661';
const ui = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, confirm: vi.fn(async (_o: unknown) => true) }));

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock('@/hooks/hr/useHrScope', () => ({
  useHrScope: () => ({ context: { companyId, branchId, enabled: true }, memberId: 'member-1', loading: false, error: null }),
}));
vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: async () => 'v2-test-token',
  getAccessSession: async () => ({ user_id: 'u1', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  assertCurrentSession: async () => undefined,
  refreshAccessSession: async () => ({ user_id: 'u1', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  expireAccessSession: async (_session: unknown, cb?: () => void) => { cb?.(); },
  signOut: async () => undefined,
}));
vi.mock('sonner', () => ({ toast: ui.toast }));
vi.mock('@/components/common/confirm/useConfirm', () => ({ useConfirm: () => ui.confirm, default: () => ui.confirm }));
vi.mock('@/components/hr/HrLeaveFormModal', () => ({
  HrLeaveFormModal: (props: { isOpen: boolean; onClose: () => void; onSubmit: (data: unknown) => void }) => (props.isOpen
    ? <div role="dialog" aria-label="신청 창 목"><button type="button" onClick={() => { props.onSubmit({}); props.onClose(); }}>목 신청 완료</button></div>
    : null),
}));

import MyLeaveClient from '../leave/MyLeaveClient';

const bucket = { policy_id: policyId, allocated_hours: 120, adjusted_hours: 0, used_hours: 20, pending_hours: 8,
  balance_hours: 100, available_hours: 92, period_start: '2026-03-01', period_end: '2027-02-28' };
const balance = { employee_id: employeeId, as_of: '2026-11-21', today: '2026-11-21', mode: 'HIRE_DATE', hired_on: '2025-03-01',
  last_day: null, last_day_source: null, contract_expired: false, mismatch: false, holidays_unavailable: false,
  annual: bucket, monthly: null, grants: [], policies: [{ id: policyId, code: 'ANNUAL', name: '연차휴가', accrual: 'STATUTORY_ANNUAL' }] };
const rows = [
  { id: reqSubmitted, document_no: 'LR-0012', leave_policy_id: policyId, starts_on: '2026-12-01', ends_on: '2026-12-01',
    units: '8.0000', status: 'SUBMITTED', cancelled: false, display_status: 'SUBMITTED' },
  { id: '66666666-6666-4666-8666-666666666662', document_no: 'LR-0009', leave_policy_id: policyId, starts_on: '2026-11-10',
    ends_on: '2026-11-10', units: '4.0000', status: 'APPROVED', cancelled: false, display_status: 'APPROVED' },
  { id: '66666666-6666-4666-8666-666666666663', document_no: 'LR-0005', leave_policy_id: '77777777-7777-4777-8777-777777777777',
    starts_on: '2026-10-02', ends_on: '2026-10-05', units: '16.0000', status: 'CANCELLED', cancelled: false, display_status: 'WITHDRAWN' },
];

type Call = { method: string; path: string; search: URLSearchParams; init: RequestInit };
let calls: Call[] = [];
let listRows: unknown[] = rows;
let balanceReply: { status: number; body: unknown } = { status: 200, body: balance };
let cancelReply: { status: number; body: unknown } = { status: 200, body: { id: reqSubmitted, status: 'CANCELLED' } };
const count = (method: string, path: string) => calls.filter(c => c.method === method && c.path === path).length;

beforeEach(() => {
  calls = []; listRows = rows;
  balanceReply = { status: 200, body: balance };
  cancelReply = { status: 200, body: { id: reqSubmitted, status: 'CANCELLED' } };
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init: RequestInit = {}) => {
    const url = new URL(String(input), 'https://example.test');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, search: url.searchParams, init });
    if (url.pathname === '/api/v2/hr/me/leave-balance') return Response.json(balanceReply.body, { status: balanceReply.status });
    if (url.pathname === '/api/v2/hr/me/leave-requests' && method === 'GET') return Response.json({ rows: listRows });
    if (url.pathname.endsWith('/cancel') && method === 'POST') return Response.json(cancelReply.body, { status: cancelReply.status });
    throw new Error(`Unexpected API ${method} ${url.pathname}`);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

async function openRequests() {
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.click(screen.getByRole('tab', { name: '내 신청' }));
  return (await screen.findByText('LR-0012')).closest('li') as HTMLElement;
}

it('열면 as_of 없이 잔여를 부르고 기준일 칸을 응답 today 로 채운다', async () => {
  render(<MyLeaveClient />);
  expect(await screen.findByRole('region', { name: '연차' })).toBeTruthy();
  const first = calls.find(c => c.path === '/api/v2/hr/me/leave-balance') as Call;
  expect(first.search.has('as_of')).toBe(false);
  expect((screen.getByLabelText('기준일') as HTMLInputElement).value).toBe('2026-11-21');
  expect(screen.getByRole('tab', { name: '내 연차' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByRole('tab', { name: '내 신청' }).getAttribute('aria-selected')).toBe('false');
});

it('기준일을 바꾸면 그 날짜를 as_of 로 다시 부른다', async () => {
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.change(screen.getByLabelText('기준일'), { target: { value: '2026-12-01' } });
  await waitFor(() => expect(calls.some(c => c.path === '/api/v2/hr/me/leave-balance'
    && c.search.get('as_of') === '2026-12-01')).toBe(true));
});

it('잔여 실패는 code 문구를 alert 로 보이고 서버 message 는 숨기며 다시 시도로 다시 부른다', async () => {
  balanceReply = { status: 404, body: { error: { code: 'EMPLOYEE_NOT_FOUND', message: 'RAW-SERVER-MESSAGE' } } };
  render(<MyLeaveClient />);
  expect((await screen.findByRole('alert')).textContent).toContain('직원 정보가 연결되지 않았습니다. 인사 담당에게 문의하세요.');
  expect(screen.queryByText(/RAW-SERVER-MESSAGE/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-balance')).toBe(2));
});

it('내 신청은 문서번호·종류·기간·시간·표시 상태를 보이고 제출 행에만 철회 버튼이 있다', async () => {
  const submitted = await openRequests();
  for (const text of ['연차휴가', '2026-12-01 ~ 2026-12-01', '1일', '제출']) expect(within(submitted).getByText(text)).toBeTruthy();
  expect(within(submitted).getByRole('button', { name: '철회' })).toBeTruthy();
  const approved = screen.getByText('LR-0009').closest('li') as HTMLElement;
  for (const text of ['4시간', '승인', '승인된 휴가 취소는 인사 담당에게 요청하세요.']) expect(within(approved).getByText(text)).toBeTruthy();
  expect(within(approved).queryByRole('button')).toBeNull();
  const withdrawn = screen.getByText('LR-0005').closest('li') as HTMLElement;
  for (const text of ['지난 휴가 종류', '2일', '철회']) expect(within(withdrawn).getByText(text)).toBeTruthy();
  expect(within(withdrawn).queryByRole('button')).toBeNull();
});

it('철회는 확인 뒤 본인 cancel 경로에 빈 본문·멱등 키로 보내고 목록과 잔여를 다시 읽는다', async () => {
  const submitted = await openRequests();
  fireEvent.click(within(submitted).getByRole('button', { name: '철회' }));
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('철회했습니다.'));
  expect(JSON.stringify(ui.confirm.mock.calls[0])).toContain('이 신청을 철회할까요? 철회하면 다시 신청해야 합니다.');
  const post = calls.find(c => c.method === 'POST') as Call;
  expect(post.path).toBe(`/api/v2/hr/me/leave-requests/${reqSubmitted}/cancel`);
  expect(post.init.body).toBe('{}');
  const headers = new Headers(post.init.headers);
  expect(headers.get('Idempotency-Key')).toBeTruthy();
  expect(headers.get('x-company-id')).toBe(companyId);
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-requests')).toBe(2));
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-balance')).toBe(2));
});

it('확인에서 취소하면 아무것도 보내지 않는다', async () => {
  ui.confirm.mockResolvedValueOnce(false);
  const submitted = await openRequests();
  fireEvent.click(within(submitted).getByRole('button', { name: '철회' }));
  await waitFor(() => expect(ui.confirm).toHaveBeenCalledTimes(1));
  expect(calls.some(c => c.method === 'POST')).toBe(false);
});

it('철회 409 는 문구를 보이고 목록을 다시 읽는다', async () => {
  cancelReply = { status: 409, body: { error: { code: 'INVALID_STATE', message: 'RAW' } } };
  const submitted = await openRequests();
  fireEvent.click(within(submitted).getByRole('button', { name: '철회' }));
  expect((await screen.findByRole('alert')).textContent).toContain('이미 처리된 신청입니다. 목록을 새로 불러왔습니다.');
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-requests')).toBe(2));
  expect(ui.toast.success).not.toHaveBeenCalled();
});

it('신청이 없으면 빈 안내와 패널 안 휴가 신청 버튼을 보이고 누르면 신청 창이 열린다', async () => {
  listRows = [];
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.click(screen.getByRole('tab', { name: '내 신청' }));
  expect(await screen.findByText('신청 내역이 없습니다.')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: '휴가 신청' }));
  expect(screen.getByRole('dialog', { name: '신청 창 목' })).toBeTruthy();
});

it('머리의 휴가 신청으로 창을 열고 신청이 끝나면 잔여를 다시 읽는다', async () => {
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.click(screen.getByRole('button', { name: '휴가 신청' }));
  fireEvent.click(screen.getByRole('button', { name: '목 신청 완료' }));
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-balance')).toBe(2));
  expect(screen.queryByRole('dialog', { name: '신청 창 목' })).toBeNull();
});
